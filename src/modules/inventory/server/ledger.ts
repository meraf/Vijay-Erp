import { db, type Tx } from '@/db/client';
import { cmp, dec, toDb } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { allocateExplicit, allocateFifo, type Allocation, type OpenLot } from '../lib/allocate';
import type { Unit } from '@/modules/masterdata/lib/convert';
import { OVERRIDE_PERMISSION, WEIGHBRIDGE_SOURCE } from '../lib/constants';
import { checkNegativeStock } from '../lib/policy';
import { postMovementSchema, reverseSchema, type PostMovementValues } from '../lib/schema';
import { InventoryError, KIND_DIRECTION, type Actor, type MovementKind, type StockWarning } from '../lib/types';
import { toBaseQuantity } from '../lib/units';
import { refreshLowStock } from './alerts';
import { loadItem, loadSettings, resolveBase, type ItemRow } from './context';
import { sqlPorts, type LedgerPorts } from './ports';
import { batchKey, one, rows, sql, type Executor } from './sql';

export interface StockMovement {
  id: string; number: string; groupId: string; occurredAt: Date; itemId: string; kind: MovementKind; direction: 1 | -1;
  qtyBase: string; enteredQty: string; enteredUnit: string; partyId: string | null; supplierLotNo: string | null; lotId: string | null;
  batchId: string | null; sourceType: string | null; sourceId: string | null; reasonCodeId: string | null; notes: string | null;
  attachments: string[]; reversalOf: string | null; createdBy: string | null; createdAt: Date;
}
export interface StockLot {
  id: string; itemId: string; lotNo: string; batchId: string | null; receiptMovementId: string; sourceType: string | null; sourceId: string | null;
  supplierId: string | null; supplierLotNo: string | null; receivedAt: Date; qtyReceived: string; qtyRemaining: string; closed: boolean;
}
export interface PostMovementInput extends PostMovementValues {
  actor: Actor;
  occurredAt?: Date;
  /** Same id again returns the movements already posted (offline replays). */
  clientMutationId?: string | null;
  now?: Date;
  /**
   * Receipts only: use this lot number instead of drawing one from the `stock_lot` sequence.
   * The weighbridge passes its report number so the lot and the report carry the same number.
   */
  lotNo?: string | null;
}
export interface PostResult { movements: StockMovement[]; warnings: StockWarning[]; replayed: boolean }

const MOVEMENT_COLS = sql.raw(`id, number, group_id AS "groupId", occurred_at AS "occurredAt", item_id AS "itemId", kind, direction::int AS direction,
  qty_base AS "qtyBase", entered_qty AS "enteredQty", entered_unit AS "enteredUnit", party_id AS "partyId", supplier_lot_no AS "supplierLotNo",
  lot_id AS "lotId", batch_id AS "batchId", source_type AS "sourceType", source_id AS "sourceId", reason_code_id AS "reasonCodeId", notes,
  attachments, reversal_of AS "reversalOf", created_by AS "createdBy", created_at AS "createdAt"`);
const LOT_COLS = sql.raw(`id, item_id AS "itemId", lot_no AS "lotNo", batch_id AS "batchId", receipt_movement_id AS "receiptMovementId", source_type AS "sourceType",
  source_id AS "sourceId", supplier_id AS "supplierId", supplier_lot_no AS "supplierLotNo", received_at AS "receivedAt", qty_received AS "qtyReceived",
  qty_remaining AS "qtyRemaining", closed`);

const movementsOfGroup = (tx: Executor, groupId: string) =>
  rows<StockMovement>(tx, sql`SELECT ${MOVEMENT_COLS} FROM stock_movements WHERE group_id = ${groupId}::uuid ORDER BY number`);

/** Makes sure the balance row exists, then locks it until the transaction ends. Always lock the balance before any lot. */
async function lockBalance(tx: Executor, itemId: string, batchId: string | null): Promise<string> {
  await tx.execute(sql`INSERT INTO stock_balances (item_id, batch_id, qty_base) VALUES (${itemId}::uuid, ${batchId}::uuid, 0) ON CONFLICT (item_id, batch_key) DO NOTHING`);
  const row = await one<{ qty: string }>(tx, sql`SELECT qty_base::text AS qty FROM stock_balances WHERE item_id = ${itemId}::uuid AND batch_key = ${batchKey(batchId)} FOR UPDATE`);
  return row!.qty;
}
const moveBalance = (tx: Executor, itemId: string, batchId: string | null, delta: string) =>
  tx.execute(sql`UPDATE stock_balances SET qty_base = qty_base + ${delta}::numeric, updated_at = now() WHERE item_id = ${itemId}::uuid AND batch_key = ${batchKey(batchId)}`);

interface NewMovement {
  id: string; groupId: string; number: string; at: Date; itemId: string; kind: MovementKind; direction: 1 | -1; qtyBase: string; enteredQty: string; enteredUnit: string;
  partyId: string | null; supplierLotNo: string | null; lotId: string | null; batchId: string | null; sourceType: string | null; sourceId: string | null;
  reasonCodeId: string | null; notes: string | null; attachments: string[]; reversalOf: string | null; createdBy: string | null; clientMutationId: string | null;
}
const insertMovement = (tx: Executor, m: NewMovement) => tx.execute(sql`
  INSERT INTO stock_movements (id, number, group_id, occurred_at, item_id, kind, direction, qty_base, entered_qty, entered_unit, party_id, supplier_lot_no, lot_id, batch_id,
    source_type, source_id, reason_code_id, notes, attachments, reversal_of, created_by, created_at, client_mutation_id)
  VALUES (${m.id}::uuid, ${m.number}, ${m.groupId}::uuid, ${(m.at).toISOString()}::timestamptz, ${m.itemId}::uuid, ${m.kind}, ${m.direction}, ${m.qtyBase}::numeric, ${m.enteredQty}::numeric, ${m.enteredUnit},
    ${m.partyId}::uuid, ${m.supplierLotNo}, ${m.lotId}::uuid, ${m.batchId}::uuid, ${m.sourceType}, ${m.sourceId}, ${m.reasonCodeId}::uuid, ${m.notes},
    ${JSON.stringify(m.attachments)}::jsonb, ${m.reversalOf}::uuid, ${m.createdBy}::uuid, ${(m.at).toISOString()}::timestamptz, ${m.clientMutationId}::uuid)`);

const summary = (m: { number: string; kind: string; itemId: string; direction: number; qtyBase: string; lotId: string | null }) =>
  ({ number: m.number, kind: m.kind, itemId: m.itemId, direction: m.direction, qtyBase: m.qtyBase, lotId: m.lotId });

async function checkReason(tx: Executor, reasonCodeId: string | null | undefined, kind: MovementKind, required: boolean) {
  if (!reasonCodeId) {
    if (required) throw new InventoryError('reason_required');
    return;
  }
  const found = await one<{ ok: boolean }>(tx, sql`SELECT (is_active AND ${kind} = ANY(applies_to)) AS ok FROM stock_reason_codes WHERE id = ${reasonCodeId}::uuid`);
  if (!found?.ok) throw new InventoryError(required ? 'reason_required' : 'invalid_input');
}

async function openLots(tx: Executor, itemId: string, batchId: string | null): Promise<OpenLot[]> {
  return rows<OpenLot>(tx, sql`
    SELECT id, lot_no AS "lotNo", received_at AS "receivedAt", qty_remaining::text AS remaining FROM stock_lots
    WHERE item_id = ${itemId}::uuid AND NOT closed AND batch_id IS NOT DISTINCT FROM ${batchId}::uuid
    ORDER BY received_at, lot_no, id FOR UPDATE`);
}

/**
 * The single write path into the stock ledger. Call it inside the caller's transaction.
 * Validates, converts to the base unit, applies the negative-stock policy, picks lots (FIFO or explicit),
 * writes the movement(s) with gap-free numbers, keeps balances and lots in step, audits, and raises low-stock alerts.
 * One call can return several movements: an issue that spans lots is split into one movement per lot.
 */
export async function postStockMovement(tx: Tx | Executor, raw: PostMovementInput, ports: LedgerPorts = sqlPorts): Promise<PostResult> {
  const { actor, occurredAt, clientMutationId = null, now = new Date(), lotNo: fixedLotNo = null, ...values } = raw;
  const parsed = postMovementSchema.safeParse(values);
  if (!parsed.success) throw new InventoryError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const input = parsed.data;

  if (clientMutationId) {
    const seen = await one<{ groupId: string }>(tx, sql`SELECT group_id AS "groupId" FROM stock_movements WHERE client_mutation_id = ${clientMutationId}::uuid`);
    if (seen) return { movements: await movementsOfGroup(tx, seen.groupId), warnings: [], replayed: true };
  }
  const item = await loadItem(tx, input.itemId);
  if (!item.isActive) throw new InventoryError('item_inactive');
  const settings = await loadSettings(tx);
  const direction = input.kind === 'count_adjustment' ? input.direction : KIND_DIRECTION[input.kind];
  if (!direction) throw new InventoryError('invalid_input', { issues: ['direction'] });
  const batchId = input.batchId ?? null;

  const isAdjustment = input.kind === 'adjustment_in' || input.kind === 'adjustment_out';
  await checkReason(tx, input.reasonCodeId, input.kind, isAdjustment);
  if (isAdjustment && !input.notes?.trim()) throw new InventoryError('note_required');

  let overrideReason: string | null = null;
  if (input.kind === 'receipt' && item.type === 'scrap' && settings.scrapRequiresWeighbridge && input.sourceType !== WEIGHBRIDGE_SOURCE) {
    overrideReason = input.weighbridgeOverrideReason?.trim() || null;
    if (!overrideReason) throw new InventoryError('scrap_requires_weighbridge', {}, 409);
    if (actor.can?.(OVERRIDE_PERMISSION) !== true) throw new InventoryError('permission_denied', {}, 403);
  }

  const { qtyBase, enteredQty, enteredUnit, baseUnit, from, base } = await resolveBase(tx, item, input.quantity, input.unit);
  const onHand = await lockBalance(tx, item.id, batchId);
  const warnings: StockWarning[] = [];
  const groupId = newId();
  const pieces: { lotId: string | null; qty: string }[] = [];

  // Stock that was issued below zero (policy warn/allow) is covered first by the next receipts, so lots never promise more than the balance.
  const deficit = cmp(onHand, '0') < 0 ? dec(onHand).neg() : dec('0');
  const covered = direction === 1 ? (deficit.lt(qtyBase) ? deficit : dec(qtyBase)) : dec('0');
  if (direction === 1) {
    pieces.push({ lotId: null, qty: qtyBase });
  } else {
    const policy = input.kind === 'count_adjustment' ? 'warn' : settings.negativeStockPolicy;
    const check = checkNegativeStock(policy, onHand, qtyBase);
    if (check.outcome === 'deny') throw new InventoryError('insufficient_stock', { available: onHand, requested: qtyBase, unit: baseUnit });
    if (check.outcome === 'warn') warnings.push({ code: 'negative_stock', params: { available: onHand, requested: qtyBase, unit: baseUnit } });
    const lots = await openLots(tx, item.id, batchId);
    let allocations: Allocation[];
    if (input.lotPicks?.length) {
      const picks = input.lotPicks.map((p) => ({ lotId: p.lotId, quantity: resolveBaseSync(item, p.quantity, from, base) }));
      allocations = allocateExplicit(lots, picks, qtyBase, baseUnit);
    } else if (settings.lotStrategy === 'explicit' && lots.length > 0 && (input.kind === 'dispatch' || input.kind === 'issue_production')) {
      throw new InventoryError('lot_pick_required');
    } else {
      const fifo = allocateFifo(lots, qtyBase);
      allocations = fifo.allocations;
      if (cmp(fifo.unallocated, '0') > 0) allocations.push({ lotId: null, quantity: fifo.unallocated });
    }
    for (const a of allocations) pieces.push({ lotId: a.lotId, qty: a.quantity });
  }

  const created: string[] = [];
  const when = occurredAt ?? now;
  const split = pieces.length > 1;
  for (const [index, piece] of pieces.entries()) {
    const id = index === 0 && input.id ? input.id : newId();
    const number = await ports.allocateNumber(tx, 'stock_movement', when);
    let lotId = piece.lotId;
    if (direction === 1) {
      lotId = newId();
      const lotNo = fixedLotNo?.trim() || await ports.allocateNumber(tx, 'stock_lot', when);
      await tx.execute(sql`
        INSERT INTO stock_lots (id, item_id, lot_no, batch_id, receipt_movement_id, source_type, source_id, supplier_id, supplier_lot_no, received_at, qty_received, qty_remaining, closed, created_at)
        VALUES (${lotId}::uuid, ${item.id}::uuid, ${lotNo}, ${batchId}::uuid, ${id}::uuid, ${input.sourceType ?? null}, ${input.sourceId ?? null}, ${input.partyId ?? null}::uuid,
          ${input.supplierLotNo?.trim() || null}, ${(when).toISOString()}::timestamptz, ${piece.qty}::numeric, ${piece.qty}::numeric, false, ${(now).toISOString()}::timestamptz)`);
    } else if (lotId) {
      await tx.execute(sql`UPDATE stock_lots SET qty_remaining = qty_remaining - ${piece.qty}::numeric, closed = (qty_remaining - ${piece.qty}::numeric = 0) WHERE id = ${lotId}::uuid`);
    }
    const movement: NewMovement = {
      id, groupId, number, at: when, itemId: item.id, kind: input.kind, direction, qtyBase: piece.qty,
      enteredQty: split ? piece.qty : enteredQty, enteredUnit: split ? baseUnit : enteredUnit,
      partyId: input.partyId ?? null, supplierLotNo: input.supplierLotNo?.trim() || null, lotId, batchId,
      sourceType: input.sourceType ?? null, sourceId: input.sourceId ?? null, reasonCodeId: input.reasonCodeId ?? null,
      notes: input.notes?.trim() || null, attachments: input.attachments ?? [], reversalOf: null, createdBy: actor.userId,
      clientMutationId: index === 0 ? clientMutationId : null,
    };
    await insertMovement(tx, movement);
    created.push(id);
    await ports.writeAudit(tx, { action: 'inventory.movement.post', entityType: 'stock_movement', entityId: id, summary: summary(movement), actor, at: now, clientMutationId: movement.clientMutationId });
  }
  await moveBalance(tx, item.id, batchId, toDb(dec(qtyBase).times(direction)));
  if (overrideReason) {
    await ports.writeAudit(tx, { action: 'inventory.scrap_receipt_override', entityType: 'stock_movement', entityId: created[0]!, summary: { itemId: item.id, qtyBase }, reason: overrideReason, actor, at: now });
  }
  await refreshLowStock(tx, item.id, ports, now);
  return { movements: await movementsOfGroup(tx, groupId), warnings, replayed: false };
}

/** Lot picks use the same unit as the movement; they are converted with the item's rules. */
function resolveBaseSync(item: ItemRow, quantity: string, from: Unit, base: Unit) {
  return toBaseQuantity(quantity, from, base, item).qtyBase;
}

/** Posts several movements in a fixed item order, so concurrent multi-line requests cannot deadlock. */
export async function postStockMovements(tx: Tx | Executor, inputs: PostMovementInput[], ports: LedgerPorts = sqlPorts): Promise<PostResult> {
  const result: PostResult = { movements: [], warnings: [], replayed: false };
  for (const input of [...inputs].sort((a, b) => (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0))) {
    const one = await postStockMovement(tx, input, ports);
    result.movements.push(...one.movements);
    result.warnings.push(...one.warnings);
    result.replayed ||= one.replayed;
  }
  return result;
}

/**
 * Stock on hand in base units. Without `batchId` it is the total over every batch;
 * with a batch id it is that batch; with `batchId: null` it is the unbatched stock only.
 */
export async function getStockOnHand(itemId: string, opts: { batchId?: string | null; tx?: Executor } = {}): Promise<string> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const row = opts.batchId === undefined
    ? await one<{ qty: string }>(executor, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS qty FROM stock_balances WHERE item_id = ${itemId}::uuid`)
    : await one<{ qty: string }>(executor, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS qty FROM stock_balances WHERE item_id = ${itemId}::uuid AND batch_key = ${batchKey(opts.batchId)}`);
  return toDb(row?.qty ?? '0');
}

/** Lots of an item, oldest first. `onlyOpen` defaults to true. */
export async function listLots(itemId: string, opts: { onlyOpen?: boolean; batchId?: string | null; tx?: Executor } = {}): Promise<StockLot[]> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const open = opts.onlyOpen ?? true;
  return rows<StockLot>(executor, sql`
    SELECT ${LOT_COLS} FROM stock_lots
    WHERE item_id = ${itemId}::uuid AND (${!open} OR NOT closed) AND (${opts.batchId === undefined} OR batch_id IS NOT DISTINCT FROM ${opts.batchId ?? null}::uuid)
    ORDER BY received_at, lot_no, id`);
}

export interface ReverseContext { actor: Actor; reasonCodeId?: string | null; clientMutationId?: string | null; now?: Date }

/**
 * Cancels a movement by posting the opposite one; the original is never edited.
 * Reversing a receipt takes the quantity back out of its own lot (refused if part of the lot was used);
 * reversing an issue puts the quantity back into the lot it came from.
 */
export async function reverseMovement(tx: Tx | Executor, movementId: string, reason: string, ctx: ReverseContext, ports: LedgerPorts = sqlPorts): Promise<StockMovement> {
  const { actor, now = new Date(), clientMutationId = null } = ctx;
  const parsed = reverseSchema.safeParse({ reason, reasonCodeId: ctx.reasonCodeId });
  if (!parsed.success) throw new InventoryError('reversal_reason_required');
  if (clientMutationId) {
    const seen = await one<{ groupId: string }>(tx, sql`SELECT group_id AS "groupId" FROM stock_movements WHERE client_mutation_id = ${clientMutationId}::uuid`);
    if (seen) return (await movementsOfGroup(tx, seen.groupId))[0]!;
  }
  const original = await one<StockMovement>(tx, sql`SELECT ${MOVEMENT_COLS} FROM stock_movements WHERE id = ${movementId}::uuid`);
  if (!original) throw new InventoryError('movement_not_found', {}, 404);
  if (original.kind === 'reversal') throw new InventoryError('cannot_reverse_reversal');
  await checkReason(tx, parsed.data.reasonCodeId, 'reversal', false);

  const onHand = await lockBalance(tx, original.itemId, original.batchId);
  if (await one(tx, sql`SELECT 1 FROM stock_movements WHERE reversal_of = ${movementId}::uuid`)) throw new InventoryError('already_reversed', {}, 409);
  const direction = (original.direction === 1 ? -1 : 1) as 1 | -1;
  const settings = await loadSettings(tx);
  const unit = (await loadItem(tx, original.itemId)).baseUnit;

  if (original.lotId) {
    const lot = await one<{ remaining: string }>(tx, sql`SELECT qty_remaining::text AS remaining FROM stock_lots WHERE id = ${original.lotId}::uuid FOR UPDATE`);
    if (direction === -1) {
      if (!lot || cmp(lot.remaining, original.qtyBase) < 0) throw new InventoryError('lot_partly_used', {}, 409);
      await tx.execute(sql`UPDATE stock_lots SET qty_remaining = qty_remaining - ${original.qtyBase}::numeric, closed = (qty_remaining - ${original.qtyBase}::numeric = 0) WHERE id = ${original.lotId}::uuid`);
    } else {
      await tx.execute(sql`UPDATE stock_lots SET qty_remaining = qty_remaining + ${original.qtyBase}::numeric, closed = false WHERE id = ${original.lotId}::uuid`);
    }
  }
  if (direction === -1 && checkNegativeStock(settings.negativeStockPolicy, onHand, original.qtyBase).outcome === 'deny') {
    throw new InventoryError('insufficient_stock', { available: onHand, requested: original.qtyBase, unit });
  }
  const id = newId();
  const groupId = newId();
  const number = await ports.allocateNumber(tx, 'stock_movement', now);
  await insertMovement(tx, {
    id, groupId, number, at: now, itemId: original.itemId, kind: 'reversal', direction, qtyBase: original.qtyBase, enteredQty: original.enteredQty, enteredUnit: original.enteredUnit,
    partyId: original.partyId, supplierLotNo: original.supplierLotNo, lotId: original.lotId, batchId: original.batchId, sourceType: null, sourceId: null,
    reasonCodeId: parsed.data.reasonCodeId ?? null, notes: parsed.data.reason, attachments: [], reversalOf: original.id, createdBy: actor.userId, clientMutationId,
  });
  await moveBalance(tx, original.itemId, original.batchId, toDb(dec(original.qtyBase).times(direction)));
  await ports.writeAudit(tx, {
    action: 'inventory.movement.reverse', entityType: 'stock_movement', entityId: original.id, before: summary(original),
    after: summary({ number, kind: 'reversal', itemId: original.itemId, direction, qtyBase: original.qtyBase, lotId: original.lotId }), reason: parsed.data.reason, actor, at: now, clientMutationId,
  });
  await refreshLowStock(tx, original.itemId, ports, now);
  return (await movementsOfGroup(tx, groupId))[0]!;
}
