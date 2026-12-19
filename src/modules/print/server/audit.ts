import { writeAudit } from '@/modules/audit/server';
import type { Executor } from '@/modules/inventory/server/sql';
import type { PrintAuditInput } from '../lib/schemas';

export const PRINT_AUDIT_ACTION = 'print.document';

export interface PrintAuditCtx {
  actor: { userId: string | null; label: string };
  now: Date;
  ip: string;
  mutationId: string | null;
}

/** One hash-chained audit row per print, download or open of a document. */
export async function recordPrint(tx: Executor, input: PrintAuditInput, ctx: PrintAuditCtx): Promise<{ recorded: true }> {
  await writeAudit(tx, {
    action: PRINT_AUDIT_ACTION, entityType: input.entityType, entityId: input.entityId,
    summary: { copies: input.copies, locale: input.locale, mode: input.mode },
    actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: ctx.now,
    ip: ctx.ip === 'unknown' ? null : ctx.ip, clientMutationId: ctx.mutationId,
  });
  return { recorded: true };
}
