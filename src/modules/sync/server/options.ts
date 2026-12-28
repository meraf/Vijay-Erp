import { sql, type SQL } from 'drizzle-orm';
import { SYNC_DEFAULTS, settings } from '../settings';

export type SyncOptions = { [K in keyof typeof SYNC_DEFAULTS]: number };
type Db = { execute: (q: SQL) => PromiseLike<Iterable<Record<string, unknown>>> };

/** A missing or invalid stored value falls back to the default. */
export async function readOptions(db: Db): Promise<SyncOptions> {
  const rows = Array.from(await db.execute(sql`select key, value from app_settings where scope = 'global' and scope_id = '' and key like 'sync.%'`));
  const out: Record<string, number> = { ...SYNC_DEFAULTS };
  for (const def of settings) {
    const parsed = def.schema.safeParse(rows.find((r) => r.key === def.key)?.value);
    if (parsed.success) out[def.key.slice('sync.'.length)] = parsed.data as number;
  }
  return out as SyncOptions;
}
