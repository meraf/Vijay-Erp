import { db } from '@/db/client';
import { plantDate } from '@/modules/batches/lib/shifts';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { stockOverview } from '@/modules/inventory/server/queries';

const TYPES = ['raw_material', 'scrap', 'finished_product'] as const;
export type KpiType = (typeof TYPES)[number];
export interface Kpi { type: KpiType; items: number; tons: number; pieces: number; low: number; out: number }
export interface OutputDay { date: string; tons: number }
export interface QualityRow { id: string; batchNo: string; product: string; status: string; inspectionId: string | null; overall: string | null }
export interface Overview {
  kpis: Kpi[];
  heldTons: number;
  output: { days: OutputDay[]; totalTons: number; todayTons: number; todayBatches: number };
  quality: QualityRow[];
}

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Everything the dashboard's top half needs, in four independent queries that run side by side
 * (one round trip of waiting instead of four in a row).
 */
export async function loadOverview(opts: { timeZone: string; now?: Date; ex?: Executor }): Promise<Overview> {
  const ex = opts.ex ?? (db as unknown as Executor);
  const today = plantDate(opts.now ?? new Date(), opts.timeZone);
  const from = addDays(today, -13);

  const [stock, levels, held, out, queue] = await Promise.all([
    rows<{ type: string; items: number; tons: number; pieces: number }>(ex, sql`
      SELECT i.type, count(*)::int AS items,
        COALESCE(sum(CASE i.base_unit WHEN 't' THEN s.q WHEN 'kg' THEN s.q / 1000 END), 0)::float8 AS tons,
        COALESCE(sum(CASE WHEN i.base_unit NOT IN ('t', 'kg') THEN s.q END), 0)::float8 AS pieces
      FROM items i
      LEFT JOIN LATERAL (SELECT COALESCE(sum(b.qty_base), 0) AS q FROM stock_balances b WHERE b.item_id = i.id) s ON true
      WHERE i.is_active AND i.type IN ('raw_material', 'scrap', 'finished_product') GROUP BY i.type`),
    stockOverview(ex, { level: 'all', sort: 'code', dir: 'asc', page: 1, pageSize: 1 }),
    rows<{ tons: number }>(ex, sql`
      SELECT COALESCE(sum(CASE i.base_unit WHEN 't' THEN b.produced_qty_base WHEN 'kg' THEN b.produced_qty_base / 1000 END), 0)::float8 AS tons
      FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.status IN ('on_hold', 'awaiting_qc')`),
    rows<{ d: string; tons: number; batches: number }>(ex, sql`
      SELECT o.output_date::text AS d, (sum(o.weight_kg) / 1000)::float8 AS tons, count(DISTINCT o.batch_id)::int AS batches
      FROM batch_outputs o WHERE o.output_date BETWEEN ${from}::date AND ${today}::date AND o.reversed_at IS NULL GROUP BY o.output_date`),
    rows<QualityRow>(ex, sql`
      SELECT b.id, b.batch_no AS "batchNo", i.code::text AS product, b.status, q.id AS "inspectionId", q.overall
      FROM production_batches b JOIN items i ON i.id = b.product_item_id
      LEFT JOIN LATERAL (SELECT x.id, x.overall FROM qc_inspections x WHERE x.batch_id = b.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1) q ON true
      WHERE b.status IN ('awaiting_qc', 'on_hold') ORDER BY b.updated_at DESC LIMIT 6`),
  ]);

  const kpis: Kpi[] = TYPES.map((type) => {
    const s = stock.find((r) => r.type === type);
    const l = levels.byType.find((r) => r.type === type);
    return { type, items: s?.items ?? 0, tons: s?.tons ?? 0, pieces: s?.pieces ?? 0, low: l?.low ?? 0, out: l?.out ?? 0 };
  });
  const byDay = new Map(out.map((r) => [r.d, r]));
  const days: OutputDay[] = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(from, i);
    return { date, tons: byDay.get(date)?.tons ?? 0 };
  });
  return {
    kpis,
    heldTons: held[0]?.tons ?? 0,
    output: { days, totalTons: days.reduce((a, d) => a + d.tons, 0), todayTons: byDay.get(today)?.tons ?? 0, todayBatches: byDay.get(today)?.batches ?? 0 },
    quality: queue,
  };
}
