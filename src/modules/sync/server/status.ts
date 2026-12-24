import { sql, type SQL } from 'drizzle-orm';
import type { HeadOfficeStatus } from '@/modules/offline/lib/save-state';
import { NEVER_SYNCED, PAYROLL } from '../config';

type Db = { execute: (q: SQL) => PromiseLike<Iterable<Record<string, unknown>>> };
const all = async (db: Db, q: SQL) => Array.from(await db.execute(q));
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
const local = () => [...NEVER_SYNCED, ...(process.env.SYNC_ALLOW_PAYROLL === 'true' ? [] : PAYROLL)];
const sent = () => sql`table_name not in (${sql.join(local().map((t) => sql`${t}`), sql`, `)})`;

/** Never claims a time later than the oldest row that head office has not acknowledged. */
export function deriveStatus(pending: number, oldest: string | null, success: string | null, error: string | null): HeadOfficeStatus {
  const bound = oldest ? new Date(Date.parse(oldest) - 1).toISOString() : null;
  const lastSyncedAt = success && bound && bound < success ? bound : success;
  return { headOffice: error ? 'error' : pending || !success ? 'pending' : 'synced', lastSyncedAt, pending };
}

export async function readOverview(db: Db) {
  const tables = await all(db, sql`select table_name, count(*)::int as n, min(created_at)::text as oldest
    from sync_outbox where acked_at is null and ${sent()} group by table_name order by table_name`);
  const [s] = await all(db, sql`select last_success_at::text as success, last_error, paused, schema_version from sync_state where peer = 'hq'`);
  const pending = tables.reduce((n, t) => n + Number(t.n), 0);
  const oldest = tables.map((t) => iso(t.oldest)!).sort()[0] ?? null;
  return {
    status: deriveStatus(pending, oldest, iso(s?.success), (s?.last_error as string) ?? null),
    lagSeconds: oldest ? Math.max(0, Math.round((Date.now() - Date.parse(oldest)) / 1000)) : 0,
    paused: Boolean(s?.paused),
    schema: (s?.schema_version as string) ?? null,
    error: (s?.last_error as string) ?? null,
    tables: tables.map((t) => ({ table: String(t.table_name), pending: Number(t.n) })),
    conflicts: (await all(db, sql`select id::text as id, table_name, row_id, created_at::text as at from sync_conflicts order by created_at desc limit 50`))
      .map((c) => ({ id: String(c.id), table: String(c.table_name), rowId: String(c.row_id), at: iso(c.at)! })),
  };
}

/** "unknown" covers records that were never queued, so nothing is claimed about them. */
export async function readRecords(db: Db, ids: string[]) {
  const found = await all(db, sql`select row_id, bool_and(acked_at is not null) as done from sync_outbox
    where row_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) and ${sent()} group by row_id`);
  const by = new Map(found.map((r) => [String(r.row_id), r.done ? 'synced' : 'pending']));
  return Object.fromEntries(ids.map((id) => [id, by.get(id) ?? 'unknown']));
}
