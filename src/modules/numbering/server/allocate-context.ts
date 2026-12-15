import { serverEnv } from '@/config/env';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { renderContextNumber, type NumberContext } from '../lib/context-tokens';
import { scopeKey, type ResetPolicy } from '../lib/template';

/**
 * Allocates the next number of a format that uses {PRODUCT} / {SHIFT}. Same rules as the platform allocator:
 * the counter row is locked and advanced inside the caller's transaction, so numbers are unique and gap-free
 * (a rolled-back transaction gives its number back). The sequence is shared by every product and shift of the same reset period.
 */
export async function allocateContextNumber(tx: Executor, key: string, at: Date, context: NumberContext, timeZone: string = serverEnv().DEFAULT_TIMEZONE): Promise<string> {
  const format = await one<{ prefix: string; template: string; reset: ResetPolicy }>(tx, sql`SELECT prefix, template, reset_policy AS "reset" FROM number_formats WHERE key = ${key}`);
  if (!format) throw new Error(`number_format_missing: ${key}`);
  const row = await one<{ seq: string }>(tx, sql`
    INSERT INTO number_sequences (key, scope_key, next_value) VALUES (${key}, ${scopeKey(format.reset, at, timeZone)}, 2)
    ON CONFLICT (key, scope_key) DO UPDATE SET next_value = number_sequences.next_value + 1
    RETURNING next_value - 1 AS seq`);
  return renderContextNumber(format.template, { seq: BigInt(row!.seq), prefix: format.prefix, at, timeZone }, context);
}
