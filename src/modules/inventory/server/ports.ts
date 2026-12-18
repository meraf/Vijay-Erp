import { writeAudit, type AuditEntry } from '@/modules/audit/server';
import { allocateNumber } from '@/modules/numbering/server';
import { notifyRole, type RoleNotification } from '@/modules/notifications/server';
import type { Executor } from './sql';

export type { AuditEntry, RoleNotification };

/**
 * What the ledger needs from the platform. The defaults below delegate to the platform helpers
 * (`@/modules/numbering/server`, `@/modules/audit/server`, `@/modules/notifications/server`), so there is one
 * implementation: gap-free numbers inside the caller's transaction and a hash-chained audit log.
 * To use other ports (for example in tests), pass your own; nothing else changes.
 */
export interface LedgerPorts {
  allocateNumber(tx: Executor, key: string, at: Date): Promise<string>;
  writeAudit(tx: Executor, entry: AuditEntry): Promise<void>;
  /** Adds a notification for a role. Skips roles that do not exist and repeats of the same dedupeKey. */
  notifyRole(tx: Executor, notification: RoleNotification): Promise<void>;
}

export const sqlPorts: LedgerPorts = {
  allocateNumber: (tx, key, at) => allocateNumber(tx, key, at),
  async writeAudit(tx, entry) {
    await writeAudit(tx, entry);
  },
  notifyRole: (tx, notification) => notifyRole(tx, notification),
};
