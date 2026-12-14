import { serverEnv } from '@/config/env';
import { newId } from '@/lib/ids';
import { GENESIS_HASH, hashRecord } from '@/modules/audit/lib/chain';
import { renderNumber, scopeKey, type ResetPolicy } from '@/modules/numbering/lib/template';
import type { Actor } from '../lib/types';
import { jsonb, one, sql, type Executor } from './sql';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  summary?: unknown;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  actor: Actor;
  at: Date;
  clientMutationId?: string | null;
}
export interface RoleNotification {
  roleKey: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  titleKey: string;
  bodyKey: string;
  params: Record<string, unknown>;
  link: string;
  dedupeKey: string;
  at: Date;
}
/**
 * What the ledger needs from the platform. The defaults below talk to the Chapter 2 tables
 * (number_formats/number_sequences, audit_log, notifications) directly, with the same rules
 * as the platform helpers: gap-free numbers inside the caller's transaction and a hash-chained audit log.
 * To use the platform helpers instead, pass your own ports; nothing else changes.
 */
export interface LedgerPorts {
  allocateNumber(tx: Executor, key: string, at: Date): Promise<string>;
  writeAudit(tx: Executor, entry: AuditEntry): Promise<void>;
  /** Adds a notification for a role. Skips roles that do not exist and repeats of the same dedupeKey. */
  notifyRole(tx: Executor, notification: RoleNotification): Promise<void>;
}

const AUDIT_LOCK = 727275;

export const sqlPorts: LedgerPorts = {
  async allocateNumber(tx, key, at) {
    const format = await one<{ prefix: string; template: string; reset: ResetPolicy }>(tx, sql`SELECT prefix, template, reset_policy AS "reset" FROM number_formats WHERE key = ${key}`);
    if (!format) throw new Error(`number_format_missing: ${key}`);
    const timeZone = serverEnv().DEFAULT_TIMEZONE;
    const row = await one<{ seq: string }>(tx, sql`
      INSERT INTO number_sequences (key, scope_key, next_value) VALUES (${key}, ${scopeKey(format.reset, at, timeZone)}, 2)
      ON CONFLICT (key, scope_key) DO UPDATE SET next_value = number_sequences.next_value + 1
      RETURNING next_value - 1 AS seq`);
    return renderNumber(format.template, { seq: BigInt(row!.seq), prefix: format.prefix, at, timeZone });
  },

  async writeAudit(tx, entry) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${AUDIT_LOCK})`);
    const last = await one<{ rowHash: string }>(tx, sql`SELECT row_hash AS "rowHash" FROM audit_log ORDER BY seq DESC LIMIT 1`);
    const prevHash = last?.rowHash ?? GENESIS_HASH;
    const record = {
      id: newId(), at: entry.at, actorUserId: entry.actor.userId, actorLabel: entry.actor.label, action: entry.action,
      entityType: entry.entityType, entityId: entry.entityId, summary: entry.summary ?? null, before: entry.before ?? null,
      after: entry.after ?? null, reason: entry.reason ?? null, ip: null, clientMutationId: entry.clientMutationId ?? null,
    };
    const rowHash = await hashRecord(record, prevHash);
    await tx.execute(sql`
      INSERT INTO audit_log (id, at, actor_user_id, actor_label, action, entity_type, entity_id, summary, before, after, reason, ip, client_mutation_id, prev_hash, row_hash)
      VALUES (${record.id}::uuid, ${(entry.at).toISOString()}::timestamptz, ${record.actorUserId}::uuid, ${record.actorLabel}, ${record.action}, ${record.entityType}, ${record.entityId},
        ${jsonb(record.summary)}, ${jsonb(record.before)}, ${jsonb(record.after)}, ${record.reason}, NULL, ${record.clientMutationId}::uuid, ${prevHash}, ${rowHash})`);
  },

  async notifyRole(tx, n) {
    await tx.execute(sql`
      INSERT INTO notifications (id, role_key, severity, title_key, body_key, params, link, dedupe_key, created_at)
      SELECT ${newId()}::uuid, r.key, ${n.severity}::text, ${n.titleKey}::text, ${n.bodyKey}::text, ${jsonb(n.params)}, ${n.link}::text, ${n.dedupeKey}::text, ${(n.at).toISOString()}::timestamptz
      FROM roles r WHERE r.key = ${n.roleKey}
      ON CONFLICT (dedupe_key) DO NOTHING`);
  },
};
