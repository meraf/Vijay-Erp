import { db } from '@/db/client';
import { plantDate } from '../lib/shifts';
import { rows, one, sql, type Executor } from '@/modules/inventory/server/sql';
import { serverEnv } from '@/config/env';
import type { BatchStatus } from '../lib/types';

export interface TodayOutput { date: string; weightKg: string; pieces: number; bundles: number; batches: number }
export interface HeldBatch { id: string; batchNo: string; productCode: string; since: Date }

/** Dashboard numbers: output recorded today (plant date), and the batches on hold. */
export async function getTodayOutput(opts: { now?: Date; timeZone?: string; tx?: Executor } = {}): Promise<TodayOutput> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const date = plantDate(opts.now ?? new Date(), opts.timeZone ?? serverEnv().DEFAULT_TIMEZONE);
  const row = await one<{ weightKg: string; pieces: string; bundles: string; batches: string }>(executor, sql`
    SELECT COALESCE(SUM(o.weight_kg), 0)::text AS "weightKg", COALESCE(SUM(o.pieces), 0)::text AS pieces, count(DISTINCT o.batch_id)::text AS batches,
      (SELECT count(*) FROM batch_bundles d JOIN batch_outputs oo ON oo.id = d.output_id WHERE oo.output_date = ${date}::date AND oo.reversed_at IS NULL AND d.voided_at IS NULL)::text AS bundles
    FROM batch_outputs o WHERE o.output_date = ${date}::date AND o.reversed_at IS NULL`);
  return { date, weightKg: row?.weightKg ?? '0', pieces: Number(row?.pieces ?? 0), bundles: Number(row?.bundles ?? 0), batches: Number(row?.batches ?? 0) };
}

export async function getHeldBatches(opts: { limit?: number; tx?: Executor } = {}): Promise<{ total: number; batches: HeldBatch[] }> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const held: BatchStatus = 'on_hold';
  const list = await rows<HeldBatch>(executor, sql`
    SELECT b.id, b.batch_no AS "batchNo", i.code::text AS "productCode",
      COALESCE((SELECT max(e.at) FROM batch_status_events e WHERE e.batch_id = b.id AND e.to_status = 'on_hold'), b.updated_at) AS since
    FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.status = ${held} ORDER BY since DESC LIMIT ${limit}`);
  const total = await one<{ n: string }>(executor, sql`SELECT count(*)::text AS n FROM production_batches WHERE status = ${held}`);
  return { total: Number(total?.n ?? 0), batches: list };
}
