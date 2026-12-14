import { z } from 'zod';
import { cmp, dec, toDb } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { absQty, canTransition, countDrift, countVariance, summarizeCount, type CountStatus } from '../lib/count';
import { COUNT_SOURCE } from '../lib/constants';
import { countCreateSchema, countEntriesSchema } from '../lib/schema';
import { InventoryError, type Actor } from '../lib/types';
import { postStockMovement, type StockMovement } from './ledger';
import { sqlPorts, type LedgerPorts } from './ports';
import { jsonb, one, rows, sql, type Executor } from './sql';

export interface CountContext { actor: Actor; now?: Date; clientMutationId?: string | null; ports?: LedgerPorts }
export interface CountSession { id: string; number: string; status: CountStatus; blind: boolean; scope: 'all' | 'items'; note: string | null; createdAt: Date; startedAt: Date | null; submittedAt: Date | null; approvedAt: Date | null }
export interface CountLine { id: string; itemId: string; batchId: string | null; snapshotQty: string | null; countedQty: string | null; variance: string | null; note: string | null; movementId: string | null }

const SESSION_COLS = sql.raw(`id, number, status, blind, scope, note, created_at AS "createdAt", started_at AS "startedAt", submitted_at AS "submittedAt", approved_at AS "approvedAt"`);
const LINE_COLS = sql.raw(`id, item_id AS "itemId", batch_id AS "batchId", snapshot_qty::text AS "snapshotQty", counted_qty::text AS "countedQty", variance::text AS variance, note, movement_id AS "movementId"`);

async function lockSession(tx: Executor, id: string): Promise<CountSession> {
  const session = await one<CountSession>(tx, sql`SELECT ${SESSION_COLS} FROM stock_count_sessions WHERE id = ${id}::uuid FOR UPDATE`);
  if (!session) throw new InventoryError('count_not_found', {}, 404);
  return session;
}
function expect(session: CountSession, to: CountStatus) {
  if (!canTransition(session.status, to)) throw new InventoryError('count_invalid_state', { status: session.status }, 409);
}
const audit = (tx: Executor, ctx: CountContext, action: string, session: CountSession, extra: { summary?: unknown; reason?: string } = {}) =>
  (ctx.ports ?? sqlPorts).writeAudit(tx, { action, entityType: 'stock_count', entityId: session.id, summary: { number: session.number, ...(extra.summary as object) }, reason: extra.reason, actor: ctx.actor, at: ctx.now ?? new Date() });

/** Creates a draft count for the chosen items, or for every active item when none are chosen. */
export async function createCountSession(tx: Executor, values: z.input<typeof countCreateSchema>, ctx: CountContext): Promise<CountSession> {
  const parsed = countCreateSchema.safeParse(values);
  if (!parsed.success) throw new InventoryError('invalid_input');
  const input = parsed.data;
  const now = ctx.now ?? new Date();
  if (ctx.clientMutationId) {
    const seen = await one<CountSession>(tx, sql`SELECT ${SESSION_COLS} FROM stock_count_sessions WHERE client_mutation_id = ${ctx.clientMutationId}::uuid`);
    if (seen) return seen;
  }
  const wanted = input.itemIds ? [...new Set(input.itemIds)] : null;
  const items = wanted
    ? await rows<{ id: string }>(tx, sql`SELECT id FROM items WHERE is_active AND id IN (SELECT (jsonb_array_elements_text(${jsonb(wanted)}))::uuid) ORDER BY id`)
    : await rows<{ id: string }>(tx, sql`SELECT id FROM items WHERE is_active ORDER BY id`);
  if (items.length === 0 || (wanted && items.length !== wanted.length)) throw new InventoryError('count_no_lines');
  const id = input.id ?? newId();
  const number = await (ctx.ports ?? sqlPorts).allocateNumber(tx, 'stock_count', now);
  await tx.execute(sql`
    INSERT INTO stock_count_sessions (id, number, status, blind, scope, note, created_by, created_at, client_mutation_id)
    VALUES (${id}::uuid, ${number}, 'draft', ${input.blind}, ${wanted ? 'items' : 'all'}, ${input.note ?? null}, ${ctx.actor.userId}::uuid, ${(now).toISOString()}::timestamptz, ${ctx.clientMutationId ?? null}::uuid)`);
  await tx.execute(sql`
    INSERT INTO stock_count_lines (id, session_id, item_id)
    SELECT (v->>'id')::uuid, ${id}::uuid, (v->>'itemId')::uuid FROM jsonb_array_elements(${jsonb(items.map((i) => ({ id: newId(), itemId: i.id })))}) v`);
  const session = (await one<CountSession>(tx, sql`SELECT ${SESSION_COLS} FROM stock_count_sessions WHERE id = ${id}::uuid`))!;
  await audit(tx, ctx, 'inventory.count.create', session, { summary: { lines: items.length, blind: input.blind } });
  return session;
}

/** Freezes the quantities in the system (one line per item and batch that holds stock) and opens counting. */
export async function startCount(tx: Executor, sessionId: string, ctx: CountContext): Promise<CountSession> {
  const session = await lockSession(tx, sessionId);
  expect(session, 'counting');
  const now = ctx.now ?? new Date();
  const itemIds = (await rows<{ itemId: string }>(tx, sql`SELECT item_id AS "itemId" FROM stock_count_lines WHERE session_id = ${sessionId}::uuid`)).map((r) => r.itemId);
  const balances = await rows<{ itemId: string; batchId: string | null; qty: string }>(tx, sql`
    SELECT item_id AS "itemId", batch_id AS "batchId", qty_base::text AS qty FROM stock_balances
    WHERE item_id IN (SELECT (jsonb_array_elements_text(${jsonb(itemIds)}))::uuid) FOR SHARE`);
  const lines = itemIds.flatMap((itemId) => {
    const held = balances.filter((b) => b.itemId === itemId);
    return (held.length > 0 ? held : [{ itemId, batchId: null, qty: '0.000' }]).map((b) => ({ id: newId(), itemId, batchId: b.batchId, qty: b.qty }));
  });
  await tx.execute(sql`DELETE FROM stock_count_lines WHERE session_id = ${sessionId}::uuid`);
  await tx.execute(sql`
    INSERT INTO stock_count_lines (id, session_id, item_id, batch_id, snapshot_qty)
    SELECT (v->>'id')::uuid, ${sessionId}::uuid, (v->>'itemId')::uuid, (v->>'batchId')::uuid, (v->>'qty')::numeric FROM jsonb_array_elements(${jsonb(lines)}) v`);
  await tx.execute(sql`UPDATE stock_count_sessions SET status = 'counting', started_at = ${(now).toISOString()}::timestamptz WHERE id = ${sessionId}::uuid`);
  await audit(tx, ctx, 'inventory.count.start', session, { summary: { lines: lines.length } });
  return { ...session, status: 'counting', startedAt: now };
}

/** Saves counted quantities (base unit) for lines of a count that is in progress. */
export async function recordCounts(tx: Executor, sessionId: string, entries: z.input<typeof countEntriesSchema>, ctx: CountContext) {
  const parsed = countEntriesSchema.safeParse(entries);
  if (!parsed.success) throw new InventoryError('invalid_input');
  const session = await lockSession(tx, sessionId);
  if (session.status !== 'counting') throw new InventoryError('count_invalid_state', { status: session.status }, 409);
  const latest = new Map(parsed.data.map((e) => [e.lineId, e]));
  const saved = await rows<{ id: string }>(tx, sql`
    UPDATE stock_count_lines l SET counted_qty = v."countedQty", variance = v."countedQty" - l.snapshot_qty, note = COALESCE(v.note, l.note),
      counted_by = ${ctx.actor.userId}::uuid, counted_at = ${(ctx.now ?? new Date()).toISOString()}::timestamptz
    FROM jsonb_to_recordset(${jsonb([...latest.values()])}) AS v("lineId" uuid, "countedQty" numeric, note text)
    WHERE l.id = v."lineId" AND l.session_id = ${sessionId}::uuid RETURNING l.id`);
  if (saved.length !== latest.size) throw new InventoryError('invalid_input', { issues: ['lineId'] });
  return summarizeCount(await rows<CountLine>(tx, sql`SELECT ${LINE_COLS} FROM stock_count_lines WHERE session_id = ${sessionId}::uuid`));
}

export async function submitCount(tx: Executor, sessionId: string, ctx: CountContext): Promise<CountSession> {
  const session = await lockSession(tx, sessionId);
  expect(session, 'review');
  const lines = await rows<CountLine>(tx, sql`SELECT ${LINE_COLS} FROM stock_count_lines WHERE session_id = ${sessionId}::uuid`);
  const sum = summarizeCount(lines);
  if (!sum.complete) throw new InventoryError('count_incomplete');
  const now = ctx.now ?? new Date();
  await tx.execute(sql`UPDATE stock_count_sessions SET status = 'review', submitted_at = ${(now).toISOString()}::timestamptz WHERE id = ${sessionId}::uuid`);
  await audit(tx, ctx, 'inventory.count.submit', session, { summary: sum });
  return { ...session, status: 'review', submittedAt: now };
}

/** Sends a count in review back to counting, for a recount. */
export async function reopenCount(tx: Executor, sessionId: string, ctx: CountContext): Promise<CountSession> {
  const session = await lockSession(tx, sessionId);
  expect(session, 'counting');
  await tx.execute(sql`UPDATE stock_count_sessions SET status = 'counting', submitted_at = NULL WHERE id = ${sessionId}::uuid`);
  await audit(tx, ctx, 'inventory.count.reopen', session);
  return { ...session, status: 'counting', submittedAt: null };
}

export interface CountDrift { lineId: string; itemId: string; snapshot: string; current: string; drift: string }
/**
 * Posts one `count_adjustment` per line whose counted quantity differs from the frozen quantity.
 * The adjustment is counted minus the frozen quantity, so movements posted while counting stay in force.
 * `drift` lists lines whose system balance moved after the freeze, for the approver's information.
 */
export async function approveCount(tx: Executor, sessionId: string, ctx: CountContext): Promise<{ movements: StockMovement[]; drift: CountDrift[] }> {
  const session = await lockSession(tx, sessionId);
  expect(session, 'approved');
  const now = ctx.now ?? new Date();
  const reason = await one<{ id: string }>(tx, sql`SELECT id FROM stock_reason_codes WHERE code = 'count_correction' AND is_active`);
  if (!reason) throw new InventoryError('reason_code_missing');
  const lines = await rows<CountLine>(tx, sql`SELECT ${LINE_COLS} FROM stock_count_lines WHERE session_id = ${sessionId}::uuid ORDER BY item_id, batch_id NULLS FIRST`);
  if (!summarizeCount(lines).complete) throw new InventoryError('count_incomplete');
  const movements: StockMovement[] = [];
  const drift: CountDrift[] = [];
  for (const line of lines) {
    const current = (await one<{ qty: string }>(tx, sql`
      SELECT COALESCE(SUM(qty_base), 0)::text AS qty FROM stock_balances WHERE item_id = ${line.itemId}::uuid AND batch_id IS NOT DISTINCT FROM ${line.batchId}::uuid`))!.qty;
    const moved = countDrift(line.snapshotQty!, current);
    if (cmp(moved, '0') !== 0) drift.push({ lineId: line.id, itemId: line.itemId, snapshot: line.snapshotQty!, current: toDb(current), drift: moved });
    const variance = countVariance(line.snapshotQty!, line.countedQty!);
    if (cmp(variance, '0') === 0) continue;
    const result = await postStockMovement(tx, {
      kind: 'count_adjustment', direction: dec(variance).gt(0) ? 1 : -1, itemId: line.itemId, quantity: absQty(variance), batchId: line.batchId,
      sourceType: COUNT_SOURCE, sourceId: sessionId, reasonCodeId: reason.id, actor: ctx.actor, occurredAt: now, now,
    }, ctx.ports);
    movements.push(...result.movements);
    await tx.execute(sql`UPDATE stock_count_lines SET movement_id = ${result.movements[0]!.id}::uuid WHERE id = ${line.id}::uuid`);
  }
  await tx.execute(sql`UPDATE stock_count_sessions SET status = 'approved', approved_by = ${ctx.actor.userId}::uuid, approved_at = ${(now).toISOString()}::timestamptz WHERE id = ${sessionId}::uuid`);
  await audit(tx, ctx, 'inventory.count.approve', session, { summary: { adjustments: movements.length, drift: drift.length } });
  return { movements, drift };
}

export async function cancelCount(tx: Executor, sessionId: string, reason: string, ctx: CountContext): Promise<CountSession> {
  if (reason.trim().length < 3) throw new InventoryError('reversal_reason_required');
  const session = await lockSession(tx, sessionId);
  expect(session, 'cancelled');
  const now = ctx.now ?? new Date();
  await tx.execute(sql`UPDATE stock_count_sessions SET status = 'cancelled', cancelled_at = ${(now).toISOString()}::timestamptz, cancel_reason = ${reason.trim()} WHERE id = ${sessionId}::uuid`);
  await audit(tx, ctx, 'inventory.count.cancel', session, { reason: reason.trim() });
  return { ...session, status: 'cancelled' };
}

export async function getCountSession(executor: Executor, sessionId: string): Promise<{ session: CountSession; lines: CountLine[] } | null> {
  const session = await one<CountSession>(executor, sql`SELECT ${SESSION_COLS} FROM stock_count_sessions WHERE id = ${sessionId}::uuid`);
  if (!session) return null;
  return { session, lines: await rows<CountLine>(executor, sql`SELECT ${LINE_COLS} FROM stock_count_lines WHERE session_id = ${sessionId}::uuid ORDER BY item_id, batch_id NULLS FIRST`) };
}
