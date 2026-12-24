import { createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { serverEnv } from '@/config/env';
import { db } from '@/db/client';

export const MAX_BODY = 3_500_000;

export const ok = (data: unknown) => Response.json({ ok: true, data }, { headers: { 'Cache-Control': 'no-store' } });
export const fail = (code: string, status: number, params: Record<string, string> = {}) =>
  Response.json({ ok: false, error: { code: `sync.errors.${code}`, params } }, { status, headers: { 'Cache-Control': 'no-store' } });

/** Only the head office (cloud role) with a shared token serves sync. */
export const token = () => {
  const env = serverEnv();
  return env.APP_ROLE === 'cloud' ? env.SYNC_SITE_TOKEN : undefined;
};

export async function schemaVersion(): Promise<string> {
  const found = await db.execute(sql`select name from _migrations order by name desc limit 1`);
  return String(found[0]?.name ?? '');
}

export const signPull = (secret: string, site: string, at: string, since: string, schema: string) =>
  createHmac('sha256', secret).update(JSON.stringify(['pull', site, at, since, schema])).digest('hex');

export function samePullSignature(expected: string, given: string) {
  const a = Buffer.from(expected), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
