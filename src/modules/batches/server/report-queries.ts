import { cmp, dec, div, toDb } from '@/lib/decimal';
import type { ReportContext, ReportRow } from '@/lib/registry-types';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { pdfT } from '@/modules/print/pdf/translate';
import { lossKg, yieldPercent } from '../lib/maths';
import { like } from './util';
import { sourceMessageKey } from '../lib/trace-graph';

/** Row sources for the batch reports. They take an executor so tests can run them on any connection. */
const t = (ctx: ReportContext, key: string) => pdfT(ctx.locale, key);
const status = (ctx: ReportContext, value: string) => t(ctx, `batches.status.${value}`);

export interface DailyOutputFilters { from?: string; to?: string; groupBy: 'day' | 'shift'; weightUnit: 'kg' | 't'; productItemId?: string }
export async function* dailyOutputRows(ex: Executor, f: DailyOutputFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const outputs = await rows<{
    date: string; shift: string | null; itemId: string; code: string; names: Names; sizeMm: string | null; weightKg: string; pieces: number; batchId: string; bundles: number;
  }>(ex, sql`
    SELECT o.output_date::text AS date, o.shift_key AS shift, i.id AS "itemId", i.code::text AS code, i.names, i.diameter_mm::text AS "sizeMm", o.weight_kg AS "weightKg", o.pieces,
      o.batch_id AS "batchId", (SELECT count(*) FROM batch_bundles bb WHERE bb.output_id = o.id AND bb.voided_at IS NULL)::int AS bundles
    FROM batch_outputs o JOIN production_batches b ON b.id = o.batch_id JOIN items i ON i.id = b.product_item_id
    WHERE o.reversed_at IS NULL AND (${!f.from} OR o.output_date >= ${f.from ?? null}::date) AND (${!f.to} OR o.output_date <= ${f.to ?? null}::date)
      AND (${!f.productItemId} OR i.id = ${f.productItemId ?? null}::uuid)
    ORDER BY o.output_date, o.shift_key NULLS FIRST, i.code, o.recorded_at`);
  const groups = new Map<string, { date: string; shift: string; code: string; names: Names; sizeMm: string | null; kg: ReturnType<typeof dec>; pieces: number; bundles: number; batches: Set<string> }>();
  for (const o of outputs) {
    const shift = f.groupBy === 'shift' ? o.shift ?? '' : '';
    const key = `${o.date}|${shift}|${o.itemId}`;
    const g = groups.get(key) ?? { date: o.date, shift, code: o.code, names: o.names, sizeMm: o.sizeMm, kg: dec('0'), pieces: 0, bundles: 0, batches: new Set<string>() };
    g.kg = g.kg.plus(o.weightKg);
    g.pieces += o.pieces;
    g.bundles += o.bundles;
    g.batches.add(o.batchId);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    yield {
      date: g.date, shift: g.shift, code: g.code, name: localizedName({ names: g.names }, ctx.locale), sizeMm: g.sizeMm ?? '',
      batches: g.batches.size, weight: f.weightUnit === 't' ? toDb(div(g.kg, '1000')) : toDb(g.kg), unit: f.weightUnit, pieces: g.pieces, bundles: g.bundles,
    };
  }
}

export interface StockByBatchFilters { status?: string; productItemId?: string; onlyInStock: boolean; search?: string }
export async function* stockByBatchRows(ex: Executor, f: StockByBatchFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const list = await rows<{ batchNo: string; status: string; heat: string | null; code: string; names: Names; unit: string; produced: string; shipped: string; onHand: string }>(ex, sql`
    SELECT b.batch_no AS "batchNo", b.status, b.heat_number AS heat, i.code::text AS code, i.names, i.base_unit AS unit, b.produced_qty_base AS produced,
      COALESCE((SELECT SUM(CASE WHEN m.kind = 'dispatch' THEN m.qty_base ELSE -m.qty_base END) FROM stock_movements m LEFT JOIN stock_movements o ON o.id = m.reversal_of
        WHERE m.batch_id = b.id AND (m.kind = 'dispatch' OR (m.kind = 'reversal' AND o.kind = 'dispatch'))), 0)::text AS shipped,
      COALESCE(bal.qty_base, 0)::text AS "onHand"
    FROM production_batches b JOIN items i ON i.id = b.product_item_id
    LEFT JOIN stock_balances bal ON bal.item_id = b.product_item_id AND bal.batch_key = b.id
    WHERE (${!f.status} OR b.status = ${f.status ?? ''}) AND (${!f.productItemId} OR b.product_item_id = ${f.productItemId ?? null}::uuid)
      AND (${!f.onlyInStock} OR COALESCE(bal.qty_base, 0) > 0)
      AND (${!f.search} OR b.batch_no ILIKE ${like(f.search ?? '')} OR b.heat_number ILIKE ${like(f.search ?? '')} OR i.code::text ILIKE ${like(f.search ?? '')})
    ORDER BY b.production_date DESC, b.batch_no`);
  for (const r of list) {
    yield {
      batchNo: r.batchNo, product: `${r.code} ${localizedName({ names: r.names }, ctx.locale)}`.trim(), heat: r.heat ?? '', status: status(ctx, r.status),
      unit: r.unit, produced: toDb(r.produced), shipped: toDb(r.shipped), onHand: toDb(r.onHand),
    };
  }
}

export interface RegisterFilters { from?: string; to?: string; status?: string; productItemId?: string; search?: string }
export async function* batchRegisterRows(ex: Executor, f: RegisterFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const list = await rows<{
    batchNo: string; date: string; status: string; code: string; names: Names; heat: string | null; rolling: string | null; shift: string | null; line: string | null;
    unit: string; produced: string; pieces: number; started: Date | null; completed: Date | null; user: string | null;
  }>(ex, sql`
    SELECT b.batch_no AS "batchNo", b.production_date::text AS date, b.status, i.code::text AS code, i.names, b.heat_number AS heat, b.rolling_batch_ref AS rolling, b.shift_key AS shift, b.line,
      i.base_unit AS unit, b.produced_qty_base AS produced, b.pieces, b.started_at AS started, b.completed_at AS completed, u.full_name AS "user"
    FROM production_batches b JOIN items i ON i.id = b.product_item_id LEFT JOIN users u ON u.id = b.created_by
    WHERE (${!f.from} OR b.production_date >= ${f.from ?? null}::date) AND (${!f.to} OR b.production_date <= ${f.to ?? null}::date)
      AND (${!f.status} OR b.status = ${f.status ?? ''}) AND (${!f.productItemId} OR b.product_item_id = ${f.productItemId ?? null}::uuid)
      AND (${!f.search} OR b.batch_no ILIKE ${like(f.search ?? '')} OR b.heat_number ILIKE ${like(f.search ?? '')} OR b.rolling_batch_ref ILIKE ${like(f.search ?? '')})
    ORDER BY b.production_date DESC, b.batch_no`);
  for (const r of list) {
    yield {
      batchNo: r.batchNo, date: r.date, product: `${r.code} ${localizedName({ names: r.names }, ctx.locale)}`.trim(), status: status(ctx, r.status), heat: r.heat ?? '', rolling: r.rolling ?? '',
      shift: r.shift ?? '', line: r.line ?? '', unit: r.unit, produced: toDb(r.produced), pieces: r.pieces, started: r.started, completed: r.completed, user: r.user ?? '',
    };
  }
}

export interface ConsumptionFilters { from?: string; to?: string; batchId?: string; itemId?: string; includeReversed: boolean }
export async function* consumptionRows(ex: Executor, f: ConsumptionFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const list = await rows<{
    batchNo: string; date: string; code: string; names: Names; lotNo: string; supplierLotNo: string | null; supplierCode: string | null; supplierNames: Names | null;
    qty: string; unit: string; kg: string | null; sourceType: string | null; sourceId: string | null; reversed: boolean;
  }>(ex, sql`
    SELECT b.batch_no AS "batchNo", b.production_date::text AS date, i.code::text AS code, i.names, l.lot_no AS "lotNo", l.supplier_lot_no AS "supplierLotNo",
      p.code::text AS "supplierCode", p.names AS "supplierNames", c.qty_base AS qty, i.base_unit AS unit, c.qty_kg AS kg, c.source_type AS "sourceType", c.source_id AS "sourceId", (c.reversed_at IS NOT NULL) AS reversed
    FROM batch_consumptions c JOIN production_batches b ON b.id = c.batch_id JOIN items i ON i.id = c.item_id JOIN stock_lots l ON l.id = c.lot_id LEFT JOIN parties p ON p.id = l.supplier_id
    WHERE (${!f.from} OR b.production_date >= ${f.from ?? null}::date) AND (${!f.to} OR b.production_date <= ${f.to ?? null}::date)
      AND (${!f.batchId} OR c.batch_id = ${f.batchId ?? null}::uuid) AND (${!f.itemId} OR c.item_id = ${f.itemId ?? null}::uuid)
      AND (${f.includeReversed} OR c.reversed_at IS NULL)
    ORDER BY b.production_date DESC, b.batch_no, c.created_at, c.id`);
  for (const r of list) {
    const type = r.sourceType ? (t(ctx, sourceMessageKey(r.sourceType))) : '';
    yield {
      batchNo: r.batchNo, date: r.date, item: `${r.code} ${localizedName({ names: r.names }, ctx.locale)}`.trim(), lotNo: r.lotNo, supplierLotNo: r.supplierLotNo ?? '',
      supplier: r.supplierNames ? localizedName({ names: r.supplierNames }, ctx.locale) || r.supplierCode || '' : '', quantity: toDb(r.qty), unit: r.unit, kg: r.kg ? toDb(r.kg) : '',
      source: r.sourceId ? `${type} ${r.sourceId}`.trim() : '', reversed: r.reversed,
    };
  }
}

export interface YieldFilters { from?: string; to?: string; status?: string; productItemId?: string }
export async function* yieldRows(ex: Executor, f: YieldFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const list = await rows<{ batchNo: string; date: string; status: string; code: string; names: Names; consumed: string; unconverted: number; output: string }>(ex, sql`
    SELECT b.batch_no AS "batchNo", b.production_date::text AS date, b.status, i.code::text AS code, i.names,
      COALESCE((SELECT SUM(c.qty_kg) FROM batch_consumptions c WHERE c.batch_id = b.id AND c.reversed_at IS NULL), 0)::text AS consumed,
      (SELECT count(*) FROM batch_consumptions c WHERE c.batch_id = b.id AND c.reversed_at IS NULL AND c.qty_kg IS NULL)::int AS unconverted,
      COALESCE((SELECT SUM(o.weight_kg) FROM batch_outputs o WHERE o.batch_id = b.id AND o.reversed_at IS NULL), 0)::text AS output
    FROM production_batches b JOIN items i ON i.id = b.product_item_id
    WHERE b.status <> 'draft' AND (${!f.from} OR b.production_date >= ${f.from ?? null}::date) AND (${!f.to} OR b.production_date <= ${f.to ?? null}::date)
      AND (${!f.status} OR b.status = ${f.status ?? ''}) AND (${!f.productItemId} OR b.product_item_id = ${f.productItemId ?? null}::uuid)
    ORDER BY b.production_date DESC, b.batch_no`);
  for (const r of list) {
    const pct = yieldPercent(r.output, r.consumed);
    yield {
      batchNo: r.batchNo, date: r.date, product: `${r.code} ${localizedName({ names: r.names }, ctx.locale)}`.trim(), status: status(ctx, r.status),
      consumedKg: toDb(r.consumed), outputKg: toDb(r.output), lossKg: cmp(r.consumed, '0') > 0 ? lossKg(r.consumed, r.output) : '', yieldPercent: pct ?? '', unconverted: r.unconverted,
    };
  }
}
