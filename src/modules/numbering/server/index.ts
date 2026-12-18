import { serverEnv } from '@/config/env';
import { renderNumber, scopeKey, type ResetPolicy } from '@/modules/numbering/lib/template';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';

async function loadFormat(tx: Executor, key: string) {
  const format = await one<{ prefix: string; template: string; reset: ResetPolicy }>(tx, sql`SELECT prefix, template, reset_policy AS "reset" FROM number_formats WHERE key = ${key}`);
  if (!format) throw new Error(`number_format_missing: ${key}`);
  return format;
}

/**
 * The only way to get a document number. Runs inside the caller's transaction, so a rolled-back document
 * gives its number back: numbers stay gap-free. Concurrent callers queue on the sequence row.
 */
export async function allocateNumber(tx: Executor, key: string, at: Date = new Date()): Promise<string> {
  const format = await loadFormat(tx, key);
  const timeZone = serverEnv().DEFAULT_TIMEZONE;
  const row = await one<{ seq: string }>(tx, sql`
    INSERT INTO number_sequences (key, scope_key, next_value) VALUES (${key}, ${scopeKey(format.reset, at, timeZone)}, 2)
    ON CONFLICT (key, scope_key) DO UPDATE SET next_value = number_sequences.next_value + 1
    RETURNING next_value - 1 AS seq`);
  return renderNumber(format.template, { seq: BigInt(row!.seq), prefix: format.prefix, at, timeZone });
}

/** The number the next allocation would produce, without using it. For settings screens and form hints only. */
export async function previewNumber(tx: Executor, key: string, at: Date = new Date()): Promise<string> {
  const format = await loadFormat(tx, key);
  const timeZone = serverEnv().DEFAULT_TIMEZONE;
  const row = await one<{ next: string }>(tx, sql`SELECT next_value::text AS next FROM number_sequences WHERE key = ${key} AND scope_key = ${scopeKey(format.reset, at, timeZone)}`);
  return renderNumber(format.template, { seq: BigInt(row?.next ?? '1'), prefix: format.prefix, at, timeZone });
}
