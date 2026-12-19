import { one, sql, type Executor } from '@/modules/inventory/server/sql';

export interface CleanupResult { sessionsDeleted: number; rateLimitsDeleted: number; idempotencyDeleted: number }

/**
 * Housekeeping for the identity tables: expired sessions, finished rate-limit windows and stored idempotent (older than 180 days)
 * answers. Safe to run at any time and as often as wanted; it never touches live sessions.
 */
export async function cleanupAuthData(executor: Executor, now: Date = new Date()): Promise<CleanupResult> {
  const stamp = now.toISOString();
  const sessions = await one<{ n: number }>(executor, sql`WITH d AS (DELETE FROM sessions WHERE expires_at < ${stamp}::timestamptz RETURNING 1) SELECT count(*)::int AS n FROM d`);
  const limits = await one<{ n: number }>(executor, sql`WITH d AS (DELETE FROM rate_limits WHERE window_start < ${stamp}::timestamptz - interval '1 day' RETURNING 1) SELECT count(*)::int AS n FROM d`);
  const stored = await one<{ n: number }>(executor, sql`WITH d AS (DELETE FROM client_mutations WHERE created_at < ${stamp}::timestamptz - interval '180 days' RETURNING 1) SELECT count(*)::int AS n FROM d`);
  return { sessionsDeleted: Number(sessions?.n ?? 0), rateLimitsDeleted: Number(limits?.n ?? 0), idempotencyDeleted: Number(stored?.n ?? 0) };
}
