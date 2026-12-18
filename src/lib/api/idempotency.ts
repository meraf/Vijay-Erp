import { sha256Hex } from '@/lib/hash';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';

export const MUTATION_HEADER = 'x-client-mutation-id';
/** A claim that never finished (process died) can be taken over after this long. */
export const STALE_CLAIM_MS = 5 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEVER_STORED = new Set(['mutation_in_progress', 'checksum_mismatch']);

export const isMutationId = (value: string | null): value is string => value !== null && UUID.test(value);
export const requestHash = (method: string, path: string, body: string) => sha256Hex(`${method.toUpperCase()}\n${path}\n${body}`);

/** 401, 5xx, mutation_in_progress and checksum_mismatch must be retried for real, never replayed. 429 is a transient answer too. */
export const isStorable = (status: number, code?: string) => status !== 401 && status !== 429 && status < 500 && !(code && NEVER_STORED.has(code));

export type Begin =
  | { kind: 'run' }
  | { kind: 'replay'; status: number; body: unknown }
  | { kind: 'in_progress' }
  | { kind: 'reused' };

interface Row { userId: string | null; route: string; requestHash: string; status: number | null; response: unknown; stale: boolean }

/** Claims the mutation id in its own statement (outside any request transaction) so a parallel duplicate sees it at once. */
export async function beginMutation(executor: Executor, input: { id: string; userId: string | null; route: string; hash: string; now: Date }): Promise<Begin> {
  const stamp = input.now.toISOString();
  const claimed = await one<{ id: string }>(executor, sql`
    INSERT INTO client_mutations (id, user_id, route, request_hash, created_at) VALUES (${input.id}::uuid, ${input.userId}::uuid, ${input.route}, ${input.hash}, ${stamp}::timestamptz)
    ON CONFLICT (id) DO NOTHING RETURNING id::text AS id`);
  if (claimed) return { kind: 'run' };
  const row = await one<Row>(executor, sql`
    SELECT user_id::text AS "userId", route, request_hash AS "requestHash", status, response,
      created_at < ${stamp}::timestamptz - make_interval(secs => ${STALE_CLAIM_MS / 1000}::int) AS stale
    FROM client_mutations WHERE id = ${input.id}::uuid`);
  if (!row) return beginMutation(executor, input);
  if (row.userId !== input.userId || row.route !== input.route || row.requestHash !== input.hash) return { kind: 'reused' };
  if (row.status !== null) return { kind: 'replay', status: row.status, body: row.response };
  if (!row.stale) return { kind: 'in_progress' };
  const taken = await one<{ id: string }>(executor, sql`
    UPDATE client_mutations SET created_at = ${stamp}::timestamptz WHERE id = ${input.id}::uuid AND status IS NULL AND created_at < ${stamp}::timestamptz - make_interval(secs => ${STALE_CLAIM_MS / 1000}::int)
    RETURNING id::text AS id`);
  return taken ? { kind: 'run' } : { kind: 'in_progress' };
}

/** Stores the answer. Inside the work's own transaction this makes "work done" and "answer stored" atomic. */
export async function storeResponse(executor: Executor, id: string, status: number, body: unknown): Promise<void> {
  await executor.execute(sql`UPDATE client_mutations SET status = ${status}, response = ${JSON.stringify(body)}::jsonb WHERE id = ${id}::uuid AND status IS NULL`);
}

/** Gives the id back so the client's retry runs for real (used when the answer must not be replayed). */
export async function releaseMutation(executor: Executor, id: string): Promise<void> {
  await executor.execute(sql`DELETE FROM client_mutations WHERE id = ${id}::uuid AND status IS NULL`);
}
