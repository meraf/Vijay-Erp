import { sql, one, type Executor } from '@/modules/inventory/server/sql';

export interface RateLimitInput { key: string; limit: number; windowSeconds: number; now?: Date }
export interface RateLimitResult { allowed: boolean; count: number; remaining: number; retryAfterSeconds: number }

/**
 * Fixed-window counter in the rate_limits table, shared by every server instance. Pass the global `db`
 * (not a request transaction) so a rolled-back request still counts.
 */
export async function rateLimit(executor: Executor, input: RateLimitInput): Promise<RateLimitResult> {
  const now = input.now ?? new Date();
  const w = Math.max(1, Math.floor(input.windowSeconds));
  const row = await one<{ count: number; endsIn: number }>(executor, sql`
    WITH w AS (SELECT to_timestamp(floor(extract(epoch from ${now.toISOString()}::timestamptz) / ${w}::int) * ${w}::int) AS start)
    INSERT INTO rate_limits (key, window_start, count) SELECT ${input.key}, w.start, 1 FROM w
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count, ceil(extract(epoch from (window_start + make_interval(secs => ${w}::int)) - ${now.toISOString()}::timestamptz))::int AS "endsIn"`);
  const count = Number(row?.count ?? 1);
  if (Math.random() < 0.01) await executor.execute(sql`DELETE FROM rate_limits WHERE window_start < ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`);
  return { allowed: count <= input.limit, count, remaining: Math.max(0, input.limit - count), retryAfterSeconds: Math.max(1, Number(row?.endsIn ?? w)) };
}

/** Best-effort client address for rate-limit keys and audit rows. Behind a proxy the first forwarded entry is the client. */
export function clientIp(headers: Pick<Headers, 'get'>): string {
  const raw = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim() || '';
  return /^[0-9a-fA-F:.]{3,45}$/.test(raw) ? raw : 'unknown';
}
