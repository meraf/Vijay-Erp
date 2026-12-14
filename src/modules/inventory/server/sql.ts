import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';

export { sql };
/** Anything that can run SQL: a transaction, or the global `db`. */
export type Executor = Pick<Tx, 'execute'>;

export async function rows<T>(executor: Executor, query: SQL): Promise<T[]> {
  const result = (await executor.execute(query)) as unknown;
  return (Array.isArray(result) ? result : (result as { rows: T[] }).rows) as T[];
}
export const one = async <T>(executor: Executor, query: SQL): Promise<T | undefined> => (await rows<T>(executor, query))[0];
export const jsonb = (value: unknown) => sql`${JSON.stringify(value)}::jsonb`;
export const NIL_UUID = '00000000-0000-0000-0000-000000000000';
/** The batch part of a stock_balances key: unbatched stock is the nil uuid. */
export const batchKey = (batchId: string | null | undefined) => sql`COALESCE(${batchId ?? null}::uuid, ${NIL_UUID}::uuid)`;
