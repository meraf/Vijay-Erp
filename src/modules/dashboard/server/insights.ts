import { rows, sql, type Executor } from '@/modules/inventory/server/sql';

export interface InsightDay { date: string; received: string; dispatched: string; visits: number; manual: number; certificates: number; produced: string; pieces: number }
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Defaults to the last 14 days; never more than 92. */
export function insightRange(from: string | undefined, to: string | undefined, timeZone: string) {
  const end = to && DAY.test(to) ? to : new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  const back = (n: number) => iso(new Date(Date.parse(`${end}T00:00:00Z`) - n * 86_400_000));
  const wanted = from && DAY.test(from) && from <= end ? from : back(13);
  return { from: wanted < back(91) ? back(91) : wanted, to: end };
}

/** One row per plant day. With a shift, the after-midnight part of a night shift counts on the day it began. */
export function insightDays(ex: Executor, f: { from: string; to: string; shift?: string }, timeZone: string) {
  const local = (column: string) => sql`(${sql.raw(column)} AT TIME ZONE ${timeZone})`;
  const stamped = (column: string) => sql`(SELECT CASE WHEN s.crosses_midnight AND ${local(column)}::time < s.end_time
      THEN ${local(column)}::date - 1 ELSE ${local(column)}::date END AS day
    FROM (SELECT 1) one LEFT JOIN shifts s ON s.id = ${f.shift ?? null}::uuid
    WHERE ${f.shift ?? null}::uuid IS NULL OR CASE WHEN s.crosses_midnight
      THEN ${local(column)}::time >= s.start_time OR ${local(column)}::time < s.end_time
      ELSE ${local(column)}::time >= s.start_time AND ${local(column)}::time < s.end_time END)`;
  return rows<InsightDay>(ex, sql`
    WITH days AS (SELECT generate_series(${f.from}::date, ${f.to}::date, interval '1 day')::date AS day),
    wb AS (SELECT x.day,
        coalesce(sum(t.net_kg) FILTER (WHERE t.type = 'buy'), 0) AS received,
        coalesce(sum(t.net_kg) FILTER (WHERE t.type = 'sell'), 0) AS dispatched,
        count(*)::int AS visits,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM weighbridge_passes p WHERE p.transaction_id = t.id AND p.weight_source = 'manual'))::int AS manual
      FROM weighbridge_transactions t CROSS JOIN LATERAL ${stamped('t.closed_at')} x
      WHERE t.status = 'closed' GROUP BY x.day),
    cert AS (SELECT x.day, count(*)::int AS certificates FROM certificates c CROSS JOIN LATERAL ${stamped('c.issued_at')} x
      WHERE c.status = 'valid' GROUP BY x.day),
    prod AS (SELECT o.output_date AS day, sum(o.weight_kg) AS produced, sum(o.pieces)::int AS pieces FROM batch_outputs o
      WHERE o.reversed_at IS NULL AND o.output_date BETWEEN ${f.from}::date AND ${f.to}::date
      AND (${f.shift ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM shifts s WHERE s.id = ${f.shift ?? null}::uuid
        AND CASE WHEN s.crosses_midnight THEN ${local('o.recorded_at')}::time >= s.start_time OR ${local('o.recorded_at')}::time < s.end_time
          ELSE ${local('o.recorded_at')}::time >= s.start_time AND ${local('o.recorded_at')}::time < s.end_time END))
      GROUP BY o.output_date)
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date, coalesce(wb.received, 0)::text AS received, coalesce(wb.dispatched, 0)::text AS dispatched,
      coalesce(wb.visits, 0) AS visits, coalesce(wb.manual, 0) AS manual, coalesce(cert.certificates, 0) AS certificates,
      coalesce(prod.produced, 0)::text AS produced, coalesce(prod.pieces, 0) AS pieces
    FROM days d LEFT JOIN wb USING (day) LEFT JOIN cert USING (day) LEFT JOIN prod USING (day) ORDER BY d.day`);
}
