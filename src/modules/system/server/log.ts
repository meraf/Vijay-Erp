import { db } from '@/db/client';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { getSetting } from '@/modules/settings/server';
import { scrub } from '../lib/scrub';

const tx = () => db as unknown as Executor;

export async function recordError(source: string, error: unknown, requestId?: string) {
  try {
    const text = scrub(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    await rows(tx(), sql`INSERT INTO app_logs (source, message, request_id) VALUES (${source}, ${text}, ${requestId ?? null})`);
  } catch { /* logging must never break the request */ }
}

/** Also deletes entries older than the retention setting. */
export async function recentErrors(limit = 20) {
  const days = Number(await getSetting<number>(db, 'system.logRetentionDays'));
  await rows(tx(), sql`DELETE FROM app_logs WHERE at < now() - make_interval(days => ${days}::int)`);
  return rows<{ id: string; at: string; source: string; message: string }>(tx(),
    sql`SELECT id::text, at::text, source, message FROM app_logs ORDER BY id DESC LIMIT ${limit}`);
}
