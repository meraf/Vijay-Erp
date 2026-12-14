import { cmp, dec, sub, toDb } from '@/lib/decimal';
import type { ReportContext, ReportRow } from '@/lib/registry-types';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { pdfT } from '@/modules/print/pdf/translate';
import { effectiveMinLevel, stockLevel } from '../lib/alerts';
import { countVariance } from '../lib/count';
import { rows, sql, type Executor } from './sql';

/** Row sources for the inventory reports. They take an executor so tests can run them on any connection. */
const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
const t = (ctx: ReportContext, key: string) => pdfT(ctx.locale, key);

export interface CurrentStockFilters { type?: string; lowOnly?: boolean; search?: string }
async function stockRows(ex: Executor, f: CurrentStockFilters) {
  const items = await rows<{ id: string; code: string; names: Names; type: string; unit: string; min: string | null; onHand: string }>(ex, sql`
    SELECT i.id, i.code::text AS code, i.names, i.type, i.base_unit AS unit, i.min_stock::text AS min, COALESCE(SUM(b.qty_base), 0)::text AS "onHand"
    FROM items i LEFT JOIN stock_balances b ON b.item_id = i.id
    WHERE i.is_active AND (${!f.type} OR i.type = ${f.type ?? ''})
      AND (${!f.search} OR i.code::text ILIKE ${like(f.search ?? '')} OR i.names::text ILIKE ${like(f.search ?? '')})
    GROUP BY i.id ORDER BY i.code`);
  const rules = await rows<{ itemId: string | null; minLevel: string | null; isActive: boolean }>(ex, sql`SELECT item_id AS "itemId", min_level::text AS "minLevel", is_active AS "isActive" FROM stock_alert_rules`);
  const defaultRule = rules.find((r) => r.itemId === null) ?? null;
  return items
    .map((i) => ({ ...i, min: effectiveMinLevel({ rule: rules.find((r) => r.itemId === i.id) ?? null, itemMin: i.min, defaultRule }) }))
    .filter((i) => !f.lowOnly || (i.min !== null && cmp(i.onHand, i.min) < 0));
}

export async function* currentStockRows(ex: Executor, f: CurrentStockFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (const i of await stockRows(ex, f)) {
    yield { code: i.code, name: localizedName(i, ctx.locale), type: t(ctx, `inventory.types.${i.type}`), unit: i.unit, onHand: toDb(i.onHand), minStock: i.min, status: t(ctx, `inventory.stockStatus.${stockLevel(i.onHand, i.min)}`) };
  }
}

export async function* lowStockRows(ex: Executor, f: { search?: string; type?: string }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (const i of await stockRows(ex, { ...f, lowOnly: true })) {
    yield { code: i.code, name: localizedName(i, ctx.locale), unit: i.unit, onHand: toDb(i.onHand), minStock: i.min, shortfall: toDb(sub(i.min!, i.onHand)) };
  }
}

export interface MovementFilters { from?: string; to?: string; itemId?: string; kind?: string; partyId?: string }
export async function* movementRows(ex: Executor, f: MovementFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  let cursor: { at: string; id: string } | null = null;
  for (;;) {
    const page: (ReportRow & { cursorAt: string; id: string; itemNames: Names; partyNames: Names | null; reasonNames: Names | null; kindKey: string })[] = await rows(ex, sql`
      SELECT m.id, m.occurred_at::text AS "cursorAt", m.occurred_at AS "occurredAt", m.number, i.code::text AS "itemCode", i.names AS "itemNames", m.kind AS "kindKey",
        (m.direction * m.qty_base)::text AS quantity, i.base_unit AS unit, p.names AS "partyNames", l.lot_no AS "lotNo", m.supplier_lot_no AS "supplierLotNo",
        r.names AS "reasonNames", m.notes, u.full_name AS "user"
      FROM stock_movements m
      JOIN items i ON i.id = m.item_id
      LEFT JOIN parties p ON p.id = m.party_id
      LEFT JOIN stock_lots l ON l.id = m.lot_id
      LEFT JOIN stock_reason_codes r ON r.id = m.reason_code_id
      LEFT JOIN users u ON u.id = m.created_by
      WHERE (${!f.from} OR m.occurred_at >= (${f.from ?? '1970-01-01'}::date)::timestamp AT TIME ZONE ${ctx.timeZone})
        AND (${!f.to} OR m.occurred_at < ((${f.to ?? '1970-01-01'}::date + 1)::timestamp AT TIME ZONE ${ctx.timeZone}))
        AND (${!f.itemId} OR m.item_id = ${f.itemId ?? null}::uuid) AND (${!f.kind} OR m.kind = ${f.kind ?? ''}) AND (${!f.partyId} OR m.party_id = ${f.partyId ?? null}::uuid)
        AND (${cursor === null} OR (m.occurred_at, m.id) > (${cursor?.at ?? '1970-01-01'}::timestamptz, ${cursor?.id ?? '00000000-0000-0000-0000-000000000000'}::uuid))
      ORDER BY m.occurred_at, m.id LIMIT 1000`);
    for (const r of page) {
      yield {
        number: r.number, occurredAt: r.occurredAt, itemCode: r.itemCode, itemName: localizedName({ names: r.itemNames }, ctx.locale), kind: t(ctx, `inventory.kinds.${r.kindKey}`),
        quantity: toDb(String(r.quantity)), unit: r.unit, party: r.partyNames ? localizedName({ names: r.partyNames }, ctx.locale) : null, lotNo: r.lotNo, supplierLotNo: r.supplierLotNo,
        reason: r.reasonNames ? localizedName({ names: r.reasonNames }, ctx.locale) : null, notes: r.notes, user: r.user,
      };
    }
    if (page.length < 1000) return;
    const last = page[page.length - 1]!;
    cursor = { at: last.cursorAt, id: last.id };
  }
}

export async function* lotRows(ex: Executor, f: { itemId?: string; onlyOpen?: boolean }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const onlyOpen = f.onlyOpen ?? true;
  const lots = await rows<{ lotNo: string; code: string; names: Names; receivedAt: Date; supplier: Names | null; supplierLotNo: string | null; received: string; remaining: string; unit: string; closed: boolean }>(ex, sql`
    SELECT l.lot_no AS "lotNo", i.code::text AS code, i.names, l.received_at AS "receivedAt", p.names AS supplier, l.supplier_lot_no AS "supplierLotNo",
      l.qty_received::text AS received, l.qty_remaining::text AS remaining, i.base_unit AS unit, l.closed
    FROM stock_lots l JOIN items i ON i.id = l.item_id LEFT JOIN parties p ON p.id = l.supplier_id
    WHERE (${!f.itemId} OR l.item_id = ${f.itemId ?? null}::uuid) AND (${!onlyOpen} OR NOT l.closed)
    ORDER BY i.code, l.received_at, l.lot_no`);
  for (const l of lots) {
    yield {
      lotNo: l.lotNo, itemCode: l.code, itemName: localizedName({ names: l.names }, ctx.locale), receivedAt: l.receivedAt, supplier: l.supplier ? localizedName({ names: l.supplier }, ctx.locale) : null,
      supplierLotNo: l.supplierLotNo, received: toDb(l.received), remaining: toDb(l.remaining), unit: l.unit, status: t(ctx, `inventory.lotStatus.${l.closed ? 'closed' : 'open'}`),
    };
  }
}

export async function* countVarianceRows(ex: Executor, f: { sessionId?: string; onlyDifferences?: boolean }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const lines = await rows<{ session: string; code: string; names: Names; unit: string; snapshot: string; counted: string }>(ex, sql`
    SELECT s.number AS session, i.code::text AS code, i.names, i.base_unit AS unit, l.snapshot_qty::text AS snapshot, l.counted_qty::text AS counted
    FROM stock_count_lines l JOIN stock_count_sessions s ON s.id = l.session_id JOIN items i ON i.id = l.item_id
    WHERE l.counted_qty IS NOT NULL AND s.status <> 'cancelled' AND (${!f.sessionId} OR s.id = ${f.sessionId ?? null}::uuid)
    ORDER BY s.number, i.code, l.batch_id NULLS FIRST`);
  for (const l of lines) {
    const variance = countVariance(l.snapshot, l.counted);
    if (f.onlyDifferences && dec(variance).isZero()) continue;
    yield { session: l.session, itemCode: l.code, itemName: localizedName({ names: l.names }, ctx.locale), unit: l.unit, snapshot: toDb(l.snapshot), counted: toDb(l.counted), variance };
  }
}
