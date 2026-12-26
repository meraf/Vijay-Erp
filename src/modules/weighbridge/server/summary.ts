import { db } from '@/db/client';
import { serverEnv } from '@/config/env';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { plantDate } from '@/modules/batches/lib/shifts';
import { like } from '@/modules/batches/server/util';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { plateKey } from '../lib/match';

export interface TodaySummary { date: string; onSite: number; vehiclesIn: number; vehiclesOut: number; boughtKg: string; soldKg: string; open: number }

/** The strip above the gate console and the dashboard numbers. "Today" is the plant calendar day. */
export async function getTodaySummary(opts: { now?: Date; timeZone?: string; tx?: Executor } = {}): Promise<TodaySummary> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const tz = opts.timeZone ?? serverEnv().DEFAULT_TIMEZONE;
  const date = plantDate(opts.now ?? new Date(), tz);
  const row = await one<{ onSite: string; open: string; vehiclesIn: string; vehiclesOut: string; boughtKg: string; soldKg: string }>(executor, sql`
    SELECT
      (SELECT count(*) FROM weighbridge_transactions WHERE status = 'arrival_done')::text AS "onSite",
      (SELECT count(*) FROM weighbridge_transactions WHERE status IN ('open','arrival_done','departure_done'))::text AS open,
      (SELECT count(*) FROM weighbridge_passes p JOIN weighbridge_transactions t ON t.id = p.transaction_id WHERE p.kind = 'arrival' AND t.status <> 'cancelled' AND (p.captured_at AT TIME ZONE ${tz})::date = ${date}::date)::text AS "vehiclesIn",
      (SELECT count(*) FROM weighbridge_passes p JOIN weighbridge_transactions t ON t.id = p.transaction_id WHERE p.kind = 'departure' AND t.status <> 'cancelled' AND (p.captured_at AT TIME ZONE ${tz})::date = ${date}::date)::text AS "vehiclesOut",
      COALESCE((SELECT sum(net_kg) FROM weighbridge_transactions WHERE status = 'closed' AND type = 'buy' AND (closed_at AT TIME ZONE ${tz})::date = ${date}::date), 0)::text AS "boughtKg",
      COALESCE((SELECT sum(net_kg) FROM weighbridge_transactions WHERE status = 'closed' AND type = 'sell' AND (closed_at AT TIME ZONE ${tz})::date = ${date}::date), 0)::text AS "soldKg"`);
  return {
    date, onSite: Number(row?.onSite ?? 0), open: Number(row?.open ?? 0), vehiclesIn: Number(row?.vehiclesIn ?? 0), vehiclesOut: Number(row?.vehiclesOut ?? 0),
    boughtKg: row?.boughtKg ?? '0', soldKg: row?.soldKg ?? '0',
  };
}

export interface WeighbridgeSearchHit { kind: 'transaction' | 'vehicle'; id: string; number: string; label: string; href: string }

/** Global search provider data: report numbers, plates and party names. `href` points at screens of this chapter's console. */
export async function searchWeighbridge(query: string, opts: { locale: string; limit?: number; tx?: Executor }): Promise<WeighbridgeSearchHit[]> {
  const text = query.trim();
  if (text.length < 2) return [];
  const executor = opts.tx ?? (db as unknown as Executor);
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 25);
  const byText = like(text);
  const byPlate = like(plateKey(text) || text);
  const visits = await rows<{ id: string; reportNo: string; plate: string | null; names: Names; code: string }>(executor, sql`
    SELECT t.id, t.report_no AS "reportNo", COALESCE(t.plate_front_confirmed, t.plate_rear_confirmed) AS plate, p.names, p.code::text AS code
    FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id
    WHERE t.report_no ILIKE ${byText} OR COALESCE(t.plate_front_confirmed, '') ILIKE ${byPlate} OR COALESCE(t.plate_rear_confirmed, '') ILIKE ${byPlate}
    ORDER BY t.opened_at DESC LIMIT ${limit}`);
  const vehicles = await rows<{ id: string; plateDisplay: string; plate: string }>(executor, sql`
    SELECT id, plate_display AS "plateDisplay", plate_normalized AS plate FROM vehicles WHERE plate_normalized ILIKE ${byPlate} ORDER BY last_seen_at DESC NULLS LAST LIMIT ${limit}`);
  return [
    ...visits.map((r): WeighbridgeSearchHit => ({ kind: 'transaction', id: r.id, number: r.reportNo, label: [r.plate, localizedName(r, opts.locale) || r.code].filter(Boolean).join(' · '), href: `/weighbridge/transactions/${r.id}` })),
    ...vehicles.map((r): WeighbridgeSearchHit => ({ kind: 'vehicle', id: r.id, number: r.plateDisplay, label: r.plateDisplay, href: `/weighbridge/transactions?q=${encodeURIComponent(r.plate)}` })),
  ];
}
