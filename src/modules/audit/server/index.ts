import { newId } from '@/lib/ids';
import { GENESIS_HASH, findBrokenRecord, hashRecord, type ChainedRecord } from '@/modules/audit/lib/chain';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';

/** Transaction-scoped advisory lock that serialises writers so the hash chain never forks. */
export const AUDIT_LOCK = 727275;

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  summary?: unknown;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  /** `userId` is null for system work (seed, sync, jobs). */
  actor: { userId: string | null; label: string };
  /** Supplied by the application, never by the database clock. */
  at: Date;
  clientMutationId?: string | null;
  ip?: string | null;
}

/**
 * Appends one hash-chained row to audit_log inside the caller's transaction. Rows are byte-identical to what
 * the inventory ledger ports wrote before this module existed (ip is NULL unless given).
 */
export async function writeAudit(tx: Executor, entry: AuditEntry): Promise<{ id: string; rowHash: string }> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${AUDIT_LOCK})`);
  const last = await one<{ rowHash: string }>(tx, sql`SELECT row_hash AS "rowHash" FROM audit_log ORDER BY seq DESC LIMIT 1`);
  const prevHash = last?.rowHash ?? GENESIS_HASH;
  const record = {
    id: newId(), at: entry.at, actorUserId: entry.actor.userId, actorLabel: entry.actor.label, action: entry.action,
    entityType: entry.entityType, entityId: entry.entityId, summary: entry.summary ?? null, before: entry.before ?? null,
    after: entry.after ?? null, reason: entry.reason ?? null, ip: entry.ip ?? null, clientMutationId: entry.clientMutationId ?? null,
  };
  const rowHash = await hashRecord(record, prevHash);
  await tx.execute(sql`
    INSERT INTO audit_log (id, at, actor_user_id, actor_label, action, entity_type, entity_id, summary, before, after, reason, ip, client_mutation_id, prev_hash, row_hash)
    VALUES (${record.id}::uuid, ${entry.at.toISOString()}::timestamptz, ${record.actorUserId}::uuid, ${record.actorLabel}, ${record.action}, ${record.entityType}, ${record.entityId},
      ${jsonb(record.summary)}, ${jsonb(record.before)}, ${jsonb(record.after)}, ${record.reason}, ${record.ip}, ${record.clientMutationId}::uuid, ${prevHash}, ${rowHash})`);
  return { id: record.id, rowHash };
}

export interface AuditVerification {
  ok: boolean;
  checked: number;
  /** Id of the first altered or out-of-chain record, null when intact. */
  brokenId: string | null;
}

/** Re-computes every hash from the first row. Reads in pages so memory stays flat on a long log. */
export async function verifyAuditChain(executor: Executor, options: { pageSize?: number } = {}): Promise<AuditVerification> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 1000, 1), 10_000);
  let lastSeq = '0';
  let prev = GENESIS_HASH;
  let checked = 0;
  for (;;) {
    const page = await rows<ChainedRecord & { seq: string }>(executor, sql`
      SELECT seq::text AS seq, id::text AS id,
        to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
        actor_user_id::text AS "actorUserId", actor_label AS "actorLabel", action, entity_type AS "entityType", entity_id AS "entityId",
        summary, before, after, reason, ip, client_mutation_id::text AS "clientMutationId", prev_hash AS "prevHash", row_hash AS "rowHash"
      FROM audit_log WHERE seq > ${lastSeq}::bigint ORDER BY audit_log.seq LIMIT ${pageSize}`);
    if (page.length === 0) return { ok: true, checked, brokenId: null };
    const broken = await findBrokenRecord(page, prev);
    if (broken) return { ok: false, checked, brokenId: broken };
    checked += page.length;
    const tail = page[page.length - 1]!;
    prev = tail.rowHash;
    lastSeq = tail.seq;
  }
}
