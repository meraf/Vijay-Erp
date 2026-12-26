import { writeAudit } from '@/modules/audit/server';
import type { Executor } from '@/modules/inventory/server/sql';

export interface AuditCtx { user: { id: string; fullName: string }; ip: string; now: Date }

/** One hash-chained row per view or export. Call it last: it takes a lock every other write waits for. */
export const auditOutput = (tx: Executor, c: AuditCtx, action: string, entity: { type: 'payroll_run' | 'payroll_line'; id: string }, summary: unknown) =>
  writeAudit(tx, {
    action, entityType: entity.type, entityId: entity.id, summary, at: c.now,
    actor: { userId: c.user.id, label: c.user.fullName }, ip: c.ip === 'unknown' ? null : c.ip,
  });
