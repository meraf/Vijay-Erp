import { sql, rows, one, type Executor } from '@/modules/inventory/server/sql';
import { writeAudit } from '@/modules/audit/server';
import { newId } from '@/lib/ids';
import { MasterdataError } from './errors';
import type { RuleError } from '../lib/types';

export { sql, rows, one, newId };
export type { Executor };

export interface Ctx {
  actor: { userId: string | null; label: string; can?: (permission: string) => boolean };
  now?: Date;
  ip?: string | null;
  mutationId?: string | null;
}

export const audit = (tx: Executor, ctx: Ctx, entry: { action: string; entityType: string; entityId: string; summary?: unknown; before?: unknown; after?: unknown }) =>
  writeAudit(tx, { ...entry, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: ctx.now ?? new Date(), ip: ctx.ip ?? null, clientMutationId: ctx.mutationId ?? null });

/** Throws the first problem; the rest are in `params.issues` for forms that show every field. */
export function throwFirst(errors: readonly RuleError[]): void {
  const first = errors[0];
  if (first) throw new MasterdataError(first.code, { field: first.field, ...(first.params ?? {}), issues: errors.slice(0, 20) }, 422);
}

export const toDate = (v: string | null | undefined): string => (v ? new Date(v).toISOString() : '');
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);
const dbArray = (values: readonly string[]) => sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))::text[]`;
export { dbArray };

/**
 * True when any row of any table points at `table.id` through a single-column foreign key. Reads the catalog, so tables
 * added by later chapters are covered without changing this file.
 */
export async function isReferenced(tx: Executor, table: 'items' | 'parties', id: string): Promise<boolean> {
  const fks = await rows<{ stmt: string }>(tx, sql`
    SELECT format('SELECT 1 FROM %s WHERE %I = ', c.conrelid::regclass, a.attname) AS stmt
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = ${table}::regclass AND array_length(c.conkey, 1) = 1 AND c.conrelid <> ${table}::regclass`);
  for (const { stmt } of fks) {
    const hit = await one(tx, sql.join([sql.raw(stmt), sql`${id}::uuid LIMIT 1`], sql``));
    if (hit) return true;
  }
  return false;
}
