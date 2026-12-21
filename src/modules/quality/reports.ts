import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportColumn, ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { defineReport } from '@/modules/reports/define';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined);
const period = z.object({ from: day, to: day });
type Period = z.infer<typeof period>;
const col = (key: string, type: ReportColumn['type'] = 'text'): ReportColumn => ({ key, titleKey: `quality.reports.col.${key}`, type });
const name = (ctx: ReportContext) => sql`coalesce(p.names ->> ${ctx.locale}, p.names ->> 'en')`;
const within = (column: string, f: Period, ctx: ReportContext) => {
  const d = sql`(${sql.raw(column)} AT TIME ZONE ${ctx.timeZone})::date`;
  return sql`(${f.from ?? null}::date IS NULL OR ${d} >= ${f.from ?? null}::date) AND (${f.to ?? null}::date IS NULL OR ${d} <= ${f.to ?? null}::date)`;
};
async function* stream(query: Parameters<typeof rows>[1]) {
  yield* await rows<ReportRow>(db as unknown as Executor, query);
}
const define = (id: string, columns: ReportColumn[], query: ReportDef<Period>['query']) =>
  defineReport<Period>({ id: `quality.${id}`, titleKey: `quality.reports.${id}`, permission: 'quality.view', group: 'quality', filters: period, columns, query });

const results = define('results', [col('number'), col('batchNo'), col('product'), col('date', 'date'), col('overall'), col('status')], (f, ctx) => stream(sql`
  SELECT i.number, b.batch_no AS "batchNo", ${name(ctx)} AS product, i.created_at::text AS date, i.overall, i.status
  FROM qc_inspections i JOIN production_batches b ON b.id = i.batch_id JOIN items p ON p.id = b.product_item_id
  WHERE ${within('i.created_at', f, ctx)} ORDER BY i.created_at DESC`));

const passRate = define('pass_rate', [col('product'), col('tested', 'integer'), col('passed', 'integer'), col('percent', 'integer')], (f, ctx) => stream(sql`
  SELECT ${name(ctx)} AS product, count(*)::int AS tested, count(*) FILTER (WHERE i.overall = 'pass')::int AS passed,
    round(100.0 * count(*) FILTER (WHERE i.overall = 'pass') / count(*))::int AS percent
  FROM qc_inspections i JOIN production_batches b ON b.id = i.batch_id JOIN items p ON p.id = b.product_item_id
  WHERE i.overall <> 'pending' AND ${within('i.created_at', f, ctx)} GROUP BY 1 ORDER BY 1`));

const heldAgeing = define('held_ageing', [col('batchNo'), col('product'), col('date', 'date'), col('days', 'integer')], (f, ctx) => stream(sql`
  SELECT b.batch_no AS "batchNo", ${name(ctx)} AS product, h.since::text AS date, floor(extract(epoch FROM now() - h.since) / 86400)::int AS days
  FROM production_batches b JOIN items p ON p.id = b.product_item_id
  CROSS JOIN LATERAL (SELECT coalesce(max(e.at), b.updated_at) AS since FROM batch_status_events e WHERE e.batch_id = b.id AND e.to_status = 'on_hold') h
  WHERE b.status = 'on_hold' AND ${within('h.since', f, ctx)} ORDER BY h.since`));

const register = define('certificates', [col('number'), col('version', 'integer'), col('batchNo'), col('customer'), col('date', 'date'), col('status')], (f, ctx) => stream(sql`
  SELECT c.number, c.version, b.batch_no AS "batchNo", coalesce(c.content #>> ARRAY['customer','names',${ctx.locale}], c.content #>> '{customer,names,en}') AS customer,
    c.issued_at::text AS date, c.status
  FROM certificates c JOIN production_batches b ON b.id = c.batch_id WHERE ${within('c.issued_at', f, ctx)} ORDER BY c.issued_at DESC`));

export const reports = [results, passRate, heldAgeing, register];
