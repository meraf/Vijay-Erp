import { cmp } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import type { Names } from '@/modules/masterdata/lib/names';
import { effectiveMinLevel, stockLevel } from '../lib/alerts';
import type { CountsQuery, LedgerQuery, LotsQuery, MovementsQuery, StockQuery } from '../lib/api-schemas';
import { InventoryError, type Actor } from '../lib/types';
import { refreshLowStock } from './alerts';
import { sqlPorts } from './ports';
import { jsonb, one, rows, sql, type Executor } from './sql';

const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
/** Arrays go through jsonb: the driver would otherwise expand a JS array into a record. */
const textArray = (values: readonly string[]) => sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))::text[]`;
const iso = (d?: string) => (d ? new Date(d).toISOString() : null);
export interface Page<T> { rows: T[]; total: number; page: number; pageSize: number }
const paged = <T>(list: T[], total: number, q: { page: number; pageSize: number }): Page<T> => ({ rows: list, total, page: q.page, pageSize: q.pageSize });

// ---------- stock overview ----------
export interface StockRow { itemId: string; code: string; names: Names; type: string; unit: string; onHand: string; min: string | null; level: 'ok' | 'low' | 'out' }
export interface StockOverview extends Page<StockRow> { byType: { type: string; items: number; low: number; out: number }[]; lowCount: number; outCount: number }

const LEVEL_ORDER = { out: 0, low: 1, ok: 2 } as const;

/** Active items with on-hand across all batches, the effective minimum (item rule, item minimum, default rule) and a level. */
export async function stockOverview(ex: Executor, q: StockQuery): Promise<StockOverview> {
  const items = await rows<{ itemId: string; code: string; names: Names; type: string; unit: string; min: string | null; onHand: string }>(ex, sql`
    SELECT i.id AS "itemId", i.code::text AS code, i.names, i.type, i.base_unit AS unit, i.min_stock::text AS min, COALESCE(SUM(b.qty_base), 0)::text AS "onHand"
    FROM items i LEFT JOIN stock_balances b ON b.item_id = i.id
    WHERE i.is_active AND (${!q.type} OR i.type = ${q.type ?? ''})
      AND (${!q.q} OR i.code::text ILIKE ${like(q.q ?? '')} OR i.names::text ILIKE ${like(q.q ?? '')})
    GROUP BY i.id`);
  const rules = await rows<{ itemId: string | null; minLevel: string | null; isActive: boolean }>(ex, sql`SELECT item_id AS "itemId", min_level::text AS "minLevel", is_active AS "isActive" FROM stock_alert_rules`);
  const defaultRule = rules.find((r) => r.itemId === null) ?? null;
  const all: StockRow[] = items.map((i) => {
    const min = effectiveMinLevel({ rule: rules.find((r) => r.itemId === i.itemId) ?? null, itemMin: i.min, defaultRule });
    return { itemId: i.itemId, code: i.code, names: i.names, type: i.type, unit: i.unit, onHand: i.onHand, min, level: stockLevel(i.onHand, min) };
  });
  const byTypeMap = new Map<string, { type: string; items: number; low: number; out: number }>();
  for (const r of all) {
    const t = byTypeMap.get(r.type) ?? { type: r.type, items: 0, low: 0, out: 0 };
    t.items += 1;
    if (r.level === 'low') t.low += 1;
    if (r.level === 'out') t.out += 1;
    byTypeMap.set(r.type, t);
  }
  const filtered = all.filter((r) => (q.level === 'all' ? true : q.level === 'attention' ? r.level !== 'ok' : r.level === q.level));
  const sign = q.dir === 'desc' ? -1 : 1;
  const name = (r: StockRow) => r.names.en ?? Object.values(r.names)[0] ?? '';
  filtered.sort((a, b) => {
    const order = q.sort === 'onHand' ? cmp(a.onHand, b.onHand) : q.sort === 'level' ? LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] : q.sort === 'name' ? name(a).localeCompare(name(b)) : a.code.localeCompare(b.code);
    return (order || a.code.localeCompare(b.code)) * sign;
  });
  const start = (q.page - 1) * q.pageSize;
  return {
    ...paged(filtered.slice(start, start + q.pageSize), filtered.length, q),
    byType: [...byTypeMap.values()].sort((a, b) => a.type.localeCompare(b.type)),
    lowCount: all.filter((r) => r.level === 'low').length,
    outCount: all.filter((r) => r.level === 'out').length,
  };
}

// ---------- movements ----------
const MOVEMENT_SELECT = sql.raw(`m.id, m.number, m.group_id AS "groupId", m.occurred_at::text AS "occurredAt", m.item_id AS "itemId", i.code::text AS "itemCode", i.names AS "itemNames",
  i.base_unit AS "baseUnit", m.kind, m.direction::int AS direction, m.qty_base::text AS "qtyBase", m.entered_qty::text AS "enteredQty", m.entered_unit AS "enteredUnit",
  m.party_id AS "partyId", p.code::text AS "partyCode", p.names AS "partyNames", m.supplier_lot_no AS "supplierLotNo", m.lot_id AS "lotId", l.lot_no AS "lotNo",
  m.batch_id AS "batchId", m.source_type AS "sourceType", m.source_id AS "sourceId", m.reason_code_id AS "reasonCodeId", rc.names AS "reasonNames", m.notes,
  m.attachments, m.reversal_of AS "reversalOf", m.created_by AS "createdBy", u.full_name AS "createdByName", m.created_at::text AS "createdAt"`);
const MOVEMENT_FROM = sql.raw(`stock_movements m JOIN items i ON i.id = m.item_id LEFT JOIN parties p ON p.id = m.party_id LEFT JOIN stock_lots l ON l.id = m.lot_id
  LEFT JOIN stock_reason_codes rc ON rc.id = m.reason_code_id LEFT JOIN users u ON u.id = m.created_by`);

export interface MovementRow {
  id: string; number: string; groupId: string; occurredAt: string; itemId: string; itemCode: string; itemNames: Names; baseUnit: string; kind: string; direction: 1 | -1;
  qtyBase: string; enteredQty: string; enteredUnit: string; partyId: string | null; partyCode: string | null; partyNames: Names | null; supplierLotNo: string | null;
  lotId: string | null; lotNo: string | null; batchId: string | null; sourceType: string | null; sourceId: string | null; reasonCodeId: string | null; reasonNames: Names | null;
  notes: string | null; attachments: string[]; reversalOf: string | null; createdBy: string | null; createdByName: string | null; createdAt: string;
}

export async function listMovements(ex: Executor, q: MovementsQuery): Promise<Page<MovementRow>> {
  const where = sql`
    (${!q.q} OR m.number ILIKE ${like(q.q ?? '')} OR i.code::text ILIKE ${like(q.q ?? '')} OR COALESCE(l.lot_no, '') ILIKE ${like(q.q ?? '')} OR COALESCE(m.notes, '') ILIKE ${like(q.q ?? '')})
    AND (${!q.kind} OR m.kind = ${q.kind ?? ''}) AND (${!q.itemId} OR m.item_id = ${q.itemId ?? null}::uuid)
    AND (${!q.partyId} OR m.party_id = ${q.partyId ?? null}::uuid) AND (${!q.batchId} OR m.batch_id = ${q.batchId ?? null}::uuid)
    AND (${!q.lotId} OR m.lot_id = ${q.lotId ?? null}::uuid)
    AND (${!q.from} OR m.occurred_at >= ${iso(q.from)}::timestamptz) AND (${!q.to} OR m.occurred_at < ${iso(q.to)}::timestamptz)
    AND (${!q.sourceType} OR m.source_type = ${q.sourceType ?? ''}) AND (${!q.sourceId} OR m.source_id = ${q.sourceId ?? ''})`;
  const total = (await one<{ n: number }>(ex, sql`SELECT COUNT(*)::int AS n FROM ${MOVEMENT_FROM} WHERE ${where}`))!.n;
  const order = q.dir === 'asc' ? sql.raw('ASC') : sql.raw('DESC');
  const list = await rows<MovementRow>(ex, sql`
    SELECT ${MOVEMENT_SELECT} FROM ${MOVEMENT_FROM} WHERE ${where}
    ORDER BY m.occurred_at ${order}, m.id ${order} LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return paged(list, total, q);
}

export interface MovementDetail {
  movement: MovementRow;
  reversedBy: { id: string; number: string } | null;
  reversalOfNumber: string | null;
  siblings: { id: string; number: string; lotId: string | null; lotNo: string | null; qtyBase: string }[];
  lot: { id: string; lotNo: string; qtyReceived: string; qtyRemaining: string; closed: boolean } | null;
  audit: { id: string; at: string; actorLabel: string; action: string; reason: string | null }[];
  attachments: { id: string; key: string; mime: string; size: number }[];
}

export async function getMovement(ex: Executor, id: string): Promise<MovementDetail> {
  const movement = await one<MovementRow>(ex, sql`SELECT ${MOVEMENT_SELECT} FROM ${MOVEMENT_FROM} WHERE m.id = ${id}::uuid`);
  if (!movement) throw new InventoryError('movement_not_found', {}, 404);
  const [reversedBy, original, siblings, lot, audit, attachments] = await Promise.all([
    one<{ id: string; number: string }>(ex, sql`SELECT id, number FROM stock_movements WHERE reversal_of = ${id}::uuid`),
    movement.reversalOf ? one<{ number: string }>(ex, sql`SELECT number FROM stock_movements WHERE id = ${movement.reversalOf}::uuid`) : Promise.resolve(undefined),
    rows<MovementDetail['siblings'][number]>(ex, sql`
      SELECT m.id, m.number, m.lot_id AS "lotId", l.lot_no AS "lotNo", m.qty_base::text AS "qtyBase" FROM stock_movements m LEFT JOIN stock_lots l ON l.id = m.lot_id
      WHERE m.group_id = ${movement.groupId}::uuid AND m.id <> ${id}::uuid ORDER BY m.number`),
    movement.lotId ? one<NonNullable<MovementDetail['lot']>>(ex, sql`SELECT id, lot_no AS "lotNo", qty_received::text AS "qtyReceived", qty_remaining::text AS "qtyRemaining", closed FROM stock_lots WHERE id = ${movement.lotId}::uuid`) : Promise.resolve(undefined),
    rows<MovementDetail['audit'][number]>(ex, sql`
      SELECT id, at::text AS at, actor_label AS "actorLabel", action, reason FROM audit_log WHERE entity_type = 'stock_movement' AND entity_id = ${id} ORDER BY seq`),
    movement.attachments.length ? rows<MovementDetail['attachments'][number]>(ex, sql`SELECT id, key, mime, size::int AS size FROM files WHERE id IN (SELECT jsonb_array_elements_text(${jsonb(movement.attachments)})::uuid)`) : Promise.resolve([]),
  ]);
  return { movement, reversedBy: reversedBy ?? null, reversalOfNumber: original?.number ?? null, siblings, lot: lot ?? null, audit, attachments };
}

// ---------- item ledger with running balance ----------
export interface LedgerRow { id: string; number: string; occurredAt: string; kind: string; direction: 1 | -1; qtyBase: string; signedQty: string; balance: string; lotNo: string | null; partyCode: string | null; partyNames: Names | null; batchId: string | null; notes: string | null; createdByName: string | null }
export interface ItemLedger extends Page<LedgerRow> { item: { id: string; code: string; names: Names; type: string; baseUnit: string }; onHand: string }

export async function itemLedger(ex: Executor, itemId: string, q: LedgerQuery): Promise<ItemLedger> {
  const item = await one<ItemLedger['item']>(ex, sql`SELECT id, code::text AS code, names, type, base_unit AS "baseUnit" FROM items WHERE id = ${itemId}::uuid`);
  if (!item) throw new InventoryError('item_not_found', {}, 404);
  const onHand = (await one<{ n: string }>(ex, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS n FROM stock_balances WHERE item_id = ${itemId}::uuid AND (${!q.batchId} OR batch_id = ${q.batchId ?? null}::uuid)`))!.n;
  // The window runs over the item's whole history, so a date filter still shows the true balance after each line.
  const base = sql`
    SELECT m.id, m.number, m.occurred_at, m.kind, m.direction::int AS direction, m.qty_base, m.batch_id, m.notes, m.lot_id, m.party_id, m.created_by,
      (m.direction * m.qty_base) AS signed,
      SUM(m.direction * m.qty_base) OVER (ORDER BY m.occurred_at, m.id ROWS UNBOUNDED PRECEDING) AS balance
    FROM stock_movements m WHERE m.item_id = ${itemId}::uuid AND (${!q.batchId} OR m.batch_id = ${q.batchId ?? null}::uuid)`;
  const window = sql`(${!q.from} OR x.occurred_at >= ${iso(q.from)}::timestamptz) AND (${!q.to} OR x.occurred_at < ${iso(q.to)}::timestamptz)`;
  const total = (await one<{ n: number }>(ex, sql`SELECT COUNT(*)::int AS n FROM (${base}) x WHERE ${window}`))!.n;
  const list = await rows<LedgerRow>(ex, sql`
    SELECT x.id, x.number, x.occurred_at::text AS "occurredAt", x.kind, x.direction, x.qty_base::text AS "qtyBase", x.signed::text AS "signedQty", x.balance::text AS balance,
      l.lot_no AS "lotNo", p.code::text AS "partyCode", p.names AS "partyNames", x.batch_id AS "batchId", x.notes, u.full_name AS "createdByName"
    FROM (${base}) x LEFT JOIN stock_lots l ON l.id = x.lot_id LEFT JOIN parties p ON p.id = x.party_id LEFT JOIN users u ON u.id = x.created_by
    WHERE ${window} ORDER BY x.occurred_at DESC, x.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return { ...paged(list, total, q), item, onHand };
}

// ---------- lots ----------
export interface LotRow { id: string; itemId: string; itemCode: string; itemNames: Names; baseUnit: string; lotNo: string; batchId: string | null; supplierId: string | null; supplierCode: string | null; supplierNames: Names | null; supplierLotNo: string | null; receivedAt: string; qtyReceived: string; qtyRemaining: string; closed: boolean; sourceType: string | null; sourceId: string | null; receiptMovementId: string }

export async function listLotsPage(ex: Executor, q: LotsQuery): Promise<Page<LotRow>> {
  const from = sql`stock_lots l JOIN items i ON i.id = l.item_id LEFT JOIN parties p ON p.id = l.supplier_id`;
  const where = sql`(${!q.itemId} OR l.item_id = ${q.itemId ?? null}::uuid) AND (${!q.batchId} OR l.batch_id = ${q.batchId ?? null}::uuid) AND (${!q.onlyOpen} OR NOT l.closed)
    AND (${!q.q} OR l.lot_no ILIKE ${like(q.q ?? '')} OR COALESCE(l.supplier_lot_no, '') ILIKE ${like(q.q ?? '')} OR i.code::text ILIKE ${like(q.q ?? '')})`;
  const total = (await one<{ n: number }>(ex, sql`SELECT COUNT(*)::int AS n FROM ${from} WHERE ${where}`))!.n;
  const list = await rows<LotRow>(ex, sql`
    SELECT l.id, l.item_id AS "itemId", i.code::text AS "itemCode", i.names AS "itemNames", i.base_unit AS "baseUnit", l.lot_no AS "lotNo", l.batch_id AS "batchId",
      l.supplier_id AS "supplierId", p.code::text AS "supplierCode", p.names AS "supplierNames", l.supplier_lot_no AS "supplierLotNo", l.received_at::text AS "receivedAt",
      l.qty_received::text AS "qtyReceived", l.qty_remaining::text AS "qtyRemaining", l.closed, l.source_type AS "sourceType", l.source_id AS "sourceId", l.receipt_movement_id AS "receiptMovementId"
    FROM ${from} WHERE ${where} ORDER BY l.received_at DESC, l.lot_no DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return paged(list, total, q);
}

// ---------- counts ----------
export interface CountListRow { id: string; number: string; status: string; blind: boolean; scope: string; note: string | null; createdAt: string; startedAt: string | null; submittedAt: string | null; approvedAt: string | null; lines: number; counted: number; createdByName: string | null }
export async function listCountSessions(ex: Executor, q: CountsQuery): Promise<Page<CountListRow>> {
  const where = sql`(${!q.status} OR s.status = ${q.status ?? ''})`;
  const total = (await one<{ n: number }>(ex, sql`SELECT COUNT(*)::int AS n FROM stock_count_sessions s WHERE ${where}`))!.n;
  const list = await rows<CountListRow>(ex, sql`
    SELECT s.id, s.number, s.status, s.blind, s.scope, s.note, s.created_at::text AS "createdAt", s.started_at::text AS "startedAt", s.submitted_at::text AS "submittedAt", s.approved_at::text AS "approvedAt",
      (SELECT COUNT(*)::int FROM stock_count_lines WHERE session_id = s.id) AS lines,
      (SELECT COUNT(*)::int FROM stock_count_lines WHERE session_id = s.id AND counted_qty IS NOT NULL) AS counted, u.full_name AS "createdByName"
    FROM stock_count_sessions s LEFT JOIN users u ON u.id = s.created_by WHERE ${where}
    ORDER BY s.created_at DESC, s.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return paged(list, total, q);
}

export async function countLineItems(ex: Executor, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, { code: string; names: Names; unit: string; type: string }>();
  const list = await rows<{ id: string; code: string; names: Names; unit: string; type: string }>(ex, sql`
    SELECT id, code::text AS code, names, base_unit AS unit, type FROM items WHERE id IN (SELECT jsonb_array_elements_text(${jsonb([...new Set(itemIds)])})::uuid)`);
  return new Map(list.map((i) => [i.id, i]));
}

// ---------- alert rules ----------
export interface AlertRuleRow { id: string; itemId: string | null; itemCode: string | null; itemNames: Names | null; baseUnit: string | null; minLevel: string | null; notifyRoles: string[]; isActive: boolean; updatedAt: string }
export const listAlertRules = (ex: Executor) => rows<AlertRuleRow>(ex, sql`
  SELECT r.id, r.item_id AS "itemId", i.code::text AS "itemCode", i.names AS "itemNames", i.base_unit AS "baseUnit", r.min_level::text AS "minLevel", r.notify_roles AS "notifyRoles", r.is_active AS "isActive", r.updated_at::text AS "updatedAt"
  FROM stock_alert_rules r LEFT JOIN items i ON i.id = r.item_id ORDER BY (r.item_id IS NOT NULL), i.code`);

export interface AlertRuleInput { itemId?: string | null; minLevel: string | null; notifyRoles: string[]; isActive: boolean }
/** Creates or updates the rule of one item (or the default rule when `itemId` is empty), audits it and re-evaluates the affected items. */
export async function saveAlertRule(tx: Executor, input: AlertRuleInput, ctx: { actor: Actor; now: Date; mutationId?: string | null }): Promise<AlertRuleRow> {
  const itemId = input.itemId ?? null;
  if (itemId && !(await one(tx, sql`SELECT 1 FROM items WHERE id = ${itemId}::uuid`))) throw new InventoryError('item_not_found', {}, 404);
  if (input.notifyRoles.length) {
    const known = await rows<{ key: string }>(tx, sql`SELECT key FROM roles WHERE key IN (SELECT jsonb_array_elements_text(${jsonb(input.notifyRoles)}))`);
    if (known.length !== new Set(input.notifyRoles).size) throw new InventoryError('unknown_role');
  }
  const roles = [...new Set(input.notifyRoles)];
  const before = await one<{ id: string; minLevel: string | null; notifyRoles: string[]; isActive: boolean }>(tx, sql`
    SELECT id, min_level::text AS "minLevel", notify_roles AS "notifyRoles", is_active AS "isActive" FROM stock_alert_rules WHERE item_id IS NOT DISTINCT FROM ${itemId}::uuid`);
  const id = before?.id ?? newId();
  const at = ctx.now.toISOString();
  await tx.execute(sql`
    INSERT INTO stock_alert_rules (id, item_id, min_level, notify_roles, is_active, updated_by, updated_at)
    VALUES (${id}::uuid, ${itemId}::uuid, ${input.minLevel}::numeric, ${textArray(roles)}, ${input.isActive}, ${ctx.actor.userId}::uuid, ${at}::timestamptz)
    ON CONFLICT ((COALESCE(item_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    DO UPDATE SET min_level = EXCLUDED.min_level, notify_roles = EXCLUDED.notify_roles, is_active = EXCLUDED.is_active, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
  await sqlPorts.writeAudit(tx, {
    action: before ? 'inventory.alert_rule.update' : 'inventory.alert_rule.create', entityType: 'stock_alert_rule', entityId: id,
    before: before ?? null, after: { itemId, minLevel: input.minLevel, notifyRoles: roles, isActive: input.isActive }, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null,
  });
  const affected = itemId ? [itemId] : (await rows<{ id: string }>(tx, sql`SELECT DISTINCT item_id AS id FROM stock_balances`)).map((r) => r.id);
  for (const affectedId of affected) await refreshLowStock(tx, affectedId, sqlPorts, ctx.now);
  return (await listAlertRules(tx)).find((r) => r.id === id)!;
}

export async function deleteAlertRule(tx: Executor, id: string, ctx: { actor: Actor; now: Date; mutationId?: string | null }): Promise<{ id: string }> {
  const rule = await one<{ itemId: string | null; minLevel: string | null; notifyRoles: string[]; isActive: boolean }>(tx, sql`
    SELECT item_id AS "itemId", min_level::text AS "minLevel", notify_roles AS "notifyRoles", is_active AS "isActive" FROM stock_alert_rules WHERE id = ${id}::uuid FOR UPDATE`);
  if (!rule) throw new InventoryError('alert_rule_not_found', {}, 404);
  if (!rule.itemId) throw new InventoryError('default_rule_cannot_be_deleted', {}, 409);
  await tx.execute(sql`DELETE FROM stock_alert_rules WHERE id = ${id}::uuid`);
  await sqlPorts.writeAudit(tx, { action: 'inventory.alert_rule.delete', entityType: 'stock_alert_rule', entityId: id, before: rule, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null });
  await refreshLowStock(tx, rule.itemId, sqlPorts, ctx.now);
  return { id };
}

// ---------- reason codes ----------
export interface ReasonRow { id: string; code: string; names: Names; appliesTo: string[]; sort: number; isSystem: boolean; isActive: boolean }
export const listReasonCodes = (ex: Executor, f: { kind?: string; includeInactive?: boolean }) => rows<ReasonRow>(ex, sql`
  SELECT id, code, names, applies_to AS "appliesTo", sort, is_system AS "isSystem", is_active AS "isActive" FROM stock_reason_codes
  WHERE (${!!f.includeInactive} OR is_active) AND (${!f.kind} OR ${f.kind ?? ''} = ANY(applies_to)) ORDER BY sort, code`);

export async function createReasonCode(tx: Executor, v: { code: string; names: Names; appliesTo: string[]; sort: number }, ctx: { actor: Actor; now: Date; mutationId?: string | null }): Promise<ReasonRow> {
  if (await one(tx, sql`SELECT 1 FROM stock_reason_codes WHERE code = ${v.code}`)) throw new InventoryError('reason_code_exists', {}, 409);
  const id = newId();
  await tx.execute(sql`INSERT INTO stock_reason_codes (id, code, names, applies_to, sort, is_system) VALUES (${id}::uuid, ${v.code}, ${jsonb(v.names)}, ${textArray(v.appliesTo)}, ${v.sort}, false)`);
  await sqlPorts.writeAudit(tx, { action: 'inventory.reason_code.create', entityType: 'stock_reason_code', entityId: id, after: v, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null });
  return (await one<ReasonRow>(tx, sql`SELECT id, code, names, applies_to AS "appliesTo", sort, is_system AS "isSystem", is_active AS "isActive" FROM stock_reason_codes WHERE id = ${id}::uuid`))!;
}

export async function updateReasonCode(tx: Executor, id: string, v: { names?: Names; appliesTo?: string[]; sort?: number; isActive?: boolean }, ctx: { actor: Actor; now: Date; mutationId?: string | null }): Promise<ReasonRow> {
  const before = await one<ReasonRow>(tx, sql`SELECT id, code, names, applies_to AS "appliesTo", sort, is_system AS "isSystem", is_active AS "isActive" FROM stock_reason_codes WHERE id = ${id}::uuid FOR UPDATE`);
  if (!before) throw new InventoryError('reason_code_not_found', {}, 404);
  // Built-in codes keep the kinds they apply to: other modules rely on them.
  if (before.isSystem && v.appliesTo) throw new InventoryError('system_reason_locked', {}, 409);
  const next = { names: v.names ?? before.names, appliesTo: v.appliesTo ?? before.appliesTo, sort: v.sort ?? before.sort, isActive: v.isActive ?? before.isActive };
  await tx.execute(sql`UPDATE stock_reason_codes SET names = ${jsonb(next.names)}, applies_to = ${textArray(next.appliesTo)}, sort = ${next.sort}, is_active = ${next.isActive} WHERE id = ${id}::uuid`);
  await sqlPorts.writeAudit(tx, { action: 'inventory.reason_code.update', entityType: 'stock_reason_code', entityId: id, before, after: next, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null });
  return { ...before, ...next };
}

/** Attachment ids must be real uploads of the inventory purpose. */
export async function assertAttachments(ex: Executor, ids: string[] | undefined): Promise<void> {
  if (!ids?.length) return;
  const found = await rows<{ id: string }>(ex, sql`SELECT id FROM files WHERE purpose = 'inventory-attachment' AND id IN (SELECT jsonb_array_elements_text(${jsonb(ids)})::uuid)`);
  if (found.length !== new Set(ids).size) throw new InventoryError('attachment_not_found', {}, 422);
}
