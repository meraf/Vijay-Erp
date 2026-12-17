import { cmp } from '@/lib/decimal';
import { deriveMutationId } from '@/modules/batches/server/util';
import { loadItem } from '@/modules/inventory/server/context';
import { afterDispatch, assertDispatchable } from '@/modules/inventory/server/dispatch-guard';
import { postStockMovement } from '@/modules/inventory/server/ledger';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { newId } from '@/lib/ids';
import { rows, one, sql, type Executor } from '@/modules/inventory/server/sql';
import { PERMISSION, WeighbridgeError } from '../lib/constants';
import { checkAllocations, type AllocationLine } from '../lib/allocation';
import { unresolvedBlocking } from '../lib/flags';
import { netWeight } from '../lib/net-weight';
import { closeSchema } from '../lib/schema';
import { canClose } from '../lib/status';
import { planStock } from '../lib/stock-plan';
import { iso, lockTransaction, toDate, need, addEvent, type Ctx, type TransactionRow } from './common';
import { refreshFlags } from './flags';
import { afterCloseHooks, type AfterCloseHook, type PostedLine } from './hooks';
import { loadWeighbridgeSettings } from './settings';

export interface CloseResult { transaction: TransactionRow; movements: PostedLine[]; warnings: { code: string; params: Record<string, string> }[]; replayed: boolean }

const linesOf = (tx: Executor, transactionId: string) => rows<PostedLine>(tx, sql`
  SELECT m.id, m.number, m.kind, m.item_id AS "itemId", m.batch_id AS "batchId", m.lot_id AS "lotId", m.qty_base::text AS "qtyBase"
  FROM weighbridge_stock_links l JOIN stock_movements m ON m.id = l.movement_id WHERE l.transaction_id = ${transactionId}::uuid ORDER BY m.number`);

/**
 * Closes a visit in one database transaction: checks that every weighing is confirmed and no blocking flag is left,
 * works out gross, tare and net with decimals, posts the stock effect through the ledger, writes the audit entry, then runs `afterCloseHooks`.
 * Closing again returns the first result and posts nothing twice.
 */
export async function closeTransaction(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts, hooks: AfterCloseHook[] = afterCloseHooks): Promise<CloseResult> {
  need(ctx.actor, PERMISSION.close);
  const parsed = closeSchema.safeParse(raw);
  if (!parsed.success) throw new WeighbridgeError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const v = parsed.data;
  const now = ctx.now ?? new Date();
  const t = await lockTransaction(tx, v.transactionId);
  if (t.status === 'closed') return { transaction: t, movements: await linesOf(tx, t.id), warnings: [], replayed: true };
  if (t.status === 'cancelled') throw new WeighbridgeError('transaction_final', { status: t.status }, 409);
  if (!canClose(t.status)) throw new WeighbridgeError('departure_required', { status: t.status }, 409);

  const settings = await loadWeighbridgeSettings(tx);
  const passes = await refreshFlags(tx, t, settings);
  const arrival = passes.find((p) => p.kind === 'arrival');
  const departure = passes.find((p) => p.kind === 'departure');
  if (!arrival || !departure) throw new WeighbridgeError('departure_required', { status: t.status }, 409);
  const unconfirmed = passes.filter((p) => p.verificationStatus === 'pending');
  if (unconfirmed.length > 0) throw new WeighbridgeError('pass_unverified', { passes: unconfirmed.map((p) => p.passNo).join(',') }, 409);
  const blocking = passes.flatMap((p) => unresolvedBlocking(p.flags));
  if (blocking.length > 0) throw new WeighbridgeError('blocking_flags', { codes: [...new Set(blocking.map((f) => f.code))].join(',') }, 409);

  const { grossKg, tareKg, netKg } = netWeight(t.type, { arrivalKg: arrival.weightKg, departureKg: departure.weightKg });
  if (cmp(netKg, '0') < 0) throw new WeighbridgeError('net_negative', { grossKg, tareKg, netKg }, 409);

  const item = await loadItem(tx, t.itemId);
  const allocations: AllocationLine[] = (v.allocations ?? []).map((a) => ({ batchId: a.batchId ?? null, itemId: a.itemId ?? t.itemId, weightKg: a.weightKg }));
  for (const a of allocations) {
    if (a.itemId !== t.itemId) throw new WeighbridgeError('allocation_invalid', { reason: 'item' });
    if (a.batchId) {
      const batch = await one<{ productItemId: string }>(tx, sql`SELECT product_item_id AS "productItemId" FROM production_batches WHERE id = ${a.batchId}::uuid`);
      if (!batch) throw new WeighbridgeError('batch_not_found', { batchId: a.batchId }, 404);
      if (batch.productItemId !== t.itemId) throw new WeighbridgeError('batch_item_mismatch', { batchId: a.batchId });
    }
  }
  const plan = planStock({ transactionId: t.id, reportNo: t.reportNo, type: t.type, itemId: t.itemId, itemType: item.type, batchTracked: item.batchTracked, partyId: t.partyId, netKg, allocations });
  if (allocations.length > 0 && plan.lines.length > 0) {
    const check = checkAllocations(netKg, allocations, settings.allocationToleranceKg);
    if (!check.ok) throw new WeighbridgeError(check.code, check.params, 422);
  }
  for (const a of allocations) {
    await tx.execute(sql`INSERT INTO weighbridge_allocations (id, transaction_id, batch_id, item_id, weight_kg) VALUES (${newId()}::uuid, ${t.id}::uuid, ${a.batchId}::uuid, ${a.itemId}::uuid, ${a.weightKg}::numeric)`);
  }

  const posted: PostedLine[] = [];
  const warnings: CloseResult['warnings'] = [];
  if (plan.kind === 'dispatch' && plan.lines.length > 0) {
    await assertDispatchable(tx, plan.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unit: l.unit, batchId: l.batchId })));
  }
  const occurredAt = toDate(t.type === 'buy' ? arrival.capturedAt : departure.capturedAt);
  for (const [index, line] of plan.lines.entries()) {
    const result = await postStockMovement(tx, {
      kind: line.kind, itemId: line.itemId, quantity: line.quantity, unit: line.unit, partyId: line.partyId, batchId: line.batchId,
      sourceType: line.sourceType, sourceId: line.sourceId, supplierLotNo: line.supplierLotNo, lotNo: line.lotNo, notes: line.notes,
      actor: ctx.actor, occurredAt, now, clientMutationId: await deriveMutationId(`wb-close:${t.id}`, index),
    }, ports);
    posted.push(...result.movements.map((m) => ({ id: m.id, number: m.number, kind: m.kind, itemId: m.itemId, batchId: m.batchId, lotId: m.lotId, qtyBase: m.qtyBase })));
    warnings.push(...result.warnings);
    if (plan.kind === 'dispatch') await afterDispatch(tx, result.movements, { actor: ctx.actor, now });
  }

  const notes = v.notes ? (t.notes ? `${t.notes}\n${v.notes}` : v.notes) : t.notes;
  await tx.execute(sql`
    UPDATE weighbridge_transactions SET status = 'closed', gross_kg = ${grossKg}::numeric, tare_kg = ${tareKg}::numeric, net_kg = ${netKg}::numeric,
      closed_by = ${ctx.actor.userId}::uuid, closed_at = ${iso(now)}::timestamptz, notes = ${notes} WHERE id = ${t.id}::uuid`);
  await addEvent(tx, t.id, 'closed', ctx.actor, now, { grossKg, tareKg, netKg, movements: posted.map((m) => m.number), allocations: allocations.length });
  await ports.writeAudit(tx, {
    action: 'weighbridge.transaction.close', entityType: 'weighbridge_transaction', entityId: t.id,
    before: { status: t.status }, after: { status: 'closed', grossKg, tareKg, netKg },
    summary: { reportNo: t.reportNo, type: t.type, itemId: t.itemId, partyId: t.partyId, movements: posted.map((m) => m.number), allocations }, actor: ctx.actor, at: now,
  });
  for (const hook of hooks) {
    await hook.run({ tx, transactionId: t.id, reportNo: t.reportNo, type: t.type, netKg, movements: posted, actor: ctx.actor, now, ports });
  }
  return { transaction: await lockTransaction(tx, t.id), movements: posted, warnings, replayed: false };
}

