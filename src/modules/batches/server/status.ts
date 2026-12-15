import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkTransition } from '../lib/transitions';
import { BatchError, STATUS_OVERRIDE_PERMISSION, type Actor, type BatchStatus } from '../lib/types';
import { clean, iso, notFound } from './util';

export interface StatusContext {
  actor: Actor;
  reason?: string | null;
  /** What caused the change, e.g. 'qc_inspection:<id>'. Shown in the history. */
  ref?: string | null;
  /** 'system' is used by the quality module and dispatch follow-up; people are checked against the transition table. */
  source?: 'user' | 'system';
  now?: Date;
}
export interface StatusChange { batchId: string; batchNo: string; from: BatchStatus; to: BatchStatus }

const REFUSAL_STATUS = { illegal_transition: 409, system_only: 403, override_required: 403, reason_required: 422 } as const;

/**
 * The only way a batch changes status. Locks the batch row, checks the transition table (explicit, unit-tested),
 * writes the status, the append-only event and the audit entry in the caller's transaction.
 * Chapter 8 calls it with `source: 'system'` for the automatic hold on a failed test and for release.
 */
export async function setBatchStatus(tx: Executor, batchId: string, to: BatchStatus, ctx: StatusContext, ports: LedgerPorts = sqlPorts): Promise<StatusChange> {
  const { actor, ref = null, source = 'user', now = new Date() } = ctx;
  const reason = clean(ctx.reason);
  const batch = await one<{ batchNo: string; status: BatchStatus }>(tx, sql`SELECT batch_no AS "batchNo", status FROM production_batches WHERE id = ${batchId}::uuid FOR UPDATE`);
  if (!batch) throw notFound();
  const verdict = checkTransition(batch.status, to, { source, canOverride: actor.can?.(STATUS_OVERRIDE_PERMISSION) === true, reason });
  if (!verdict.ok) throw new BatchError(verdict.code, { from: batch.status, to }, REFUSAL_STATUS[verdict.code]);

  await tx.execute(sql`
    UPDATE production_batches SET status = ${to},
      started_at = CASE WHEN ${to}::text = 'in_production' THEN COALESCE(started_at, ${iso(now)}::timestamptz) ELSE started_at END,
      completed_at = CASE WHEN ${to}::text = 'awaiting_qc' THEN ${iso(now)}::timestamptz WHEN ${to}::text IN ('draft', 'in_production') THEN NULL ELSE completed_at END
    WHERE id = ${batchId}::uuid`);
  await tx.execute(sql`
    INSERT INTO batch_status_events (id, batch_id, from_status, to_status, reason, ref, source, actor_user_id, actor_label, at)
    VALUES (${newId()}::uuid, ${batchId}::uuid, ${batch.status}, ${to}, ${reason}, ${ref}, ${source}, ${actor.userId}::uuid, ${actor.label}, ${iso(now)}::timestamptz)`);
  await ports.writeAudit(tx, {
    action: 'batches.status.change', entityType: 'production_batch', entityId: batchId,
    before: { status: batch.status }, after: { status: to }, summary: { batchNo: batch.batchNo, kind: verdict.transition.kind, source, ref }, reason, actor, at: now,
  });
  return { batchId, batchNo: batch.batchNo, from: batch.status, to };
}
