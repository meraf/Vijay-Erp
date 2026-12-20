import { newId } from '@/lib/ids';
import { setBatchStatus, type BatchStatus } from '@/modules/batches/server';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { approveSchema, decideSchema } from '../lib/schema';
import { QualityError, type Actor, type Decision, type InspectionDetail, type InspectionStatus, type Overall } from '../lib/types';
import { clean, iso, parse, requirePermission } from './common';
import { getInspection } from './inspections';
import { loadQualitySettings } from './settings';

interface Locked { status: InspectionStatus; overall: Overall; enteredBy: string; number: string; batchId: string; batchNo: string }

async function lockForReview(tx: Executor, id: string): Promise<Locked> {
  const row = await one<Locked>(tx, sql`
    SELECT q.status, q.overall, q.entered_by AS "enteredBy", q.number, q.batch_id AS "batchId", b.batch_no AS "batchNo"
    FROM qc_inspections q JOIN production_batches b ON b.id = q.batch_id WHERE q.id = ${id}::uuid FOR UPDATE OF q`);
  if (!row) throw new QualityError('inspection_not_found', {}, 404);
  if (row.status !== 'submitted') throw new QualityError('inspection_not_submitted', { status: row.status }, 409);
  return row;
}

/** With separation of duties on (the default), the person who entered the results cannot approve or decide on them. */
async function checkSeparation(tx: Executor, row: Locked, actor: Actor): Promise<void> {
  if ((await loadQualitySettings(tx)).separationOfDuties && row.enteredBy === actor.userId) throw new QualityError('separation_of_duties', {}, 403);
}

/**
 * Approves a passed inspection (`quality.approve`). The batch moves from awaiting_qc to released (system source). A batch that is on hold
 * for another reason stays on hold: lifting a hold is a decision (`decideHold`), not a side effect of an approval.
 */
export async function approveInspection(tx: Executor, id: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<InspectionDetail> {
  requirePermission(ctx.actor, 'quality.approve');
  const v = parse(approveSchema, input ?? {});
  const row = await lockForReview(tx, id);
  if (row.overall !== 'pass') throw new QualityError('approve_requires_pass', { overall: row.overall }, 409);
  await checkSeparation(tx, row, ctx.actor);
  const now = ctx.now ?? new Date();
  await tx.execute(sql`UPDATE qc_inspections SET status = 'approved', approved_by = ${ctx.actor.userId}::uuid, approved_at = ${iso(now)}::timestamptz WHERE id = ${id}::uuid`);
  const batch = await one<{ status: BatchStatus }>(tx, sql`SELECT status FROM production_batches WHERE id = ${row.batchId}::uuid`);
  let released = false;
  if (batch?.status === 'awaiting_qc') {
    await setBatchStatus(tx, row.batchId, 'released', { actor: ctx.actor, source: 'system', ref: 'qc_approved', reason: row.number, now }, ports);
    released = true;
  }
  await ports.writeAudit(tx, { action: 'quality.inspection.approve', entityType: 'qc_inspection', entityId: id, summary: { number: row.number, batchNo: row.batchNo, released }, reason: clean(v.note), actor: ctx.actor, at: now });
  return (await getInspection(tx, id))!;
}

const TARGET: Record<Decision, BatchStatus> = { release: 'released', reject: 'rejected', rework: 'in_production' };

/**
 * Decision on a failed inspection (`quality.decide`, reason mandatory): release as an accepted deviation, reject the batch, or send it
 * back to production for rework. Writes `qc_decisions` and the matching batch status (system source).
 */
export async function decideHold(tx: Executor, id: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<InspectionDetail> {
  requirePermission(ctx.actor, 'quality.decide');
  const v = parse(decideSchema, input);
  const row = await lockForReview(tx, id);
  if (row.overall !== 'fail') throw new QualityError('decision_not_needed', { overall: row.overall }, 409);
  await checkSeparation(tx, row, ctx.actor);
  const now = ctx.now ?? new Date();
  await tx.execute(sql`
    INSERT INTO qc_decisions (id, inspection_id, decision, reason, decided_by, decided_at)
    VALUES (${newId()}::uuid, ${id}::uuid, ${v.decision}, ${v.reason}, ${ctx.actor.userId}::uuid, ${iso(now)}::timestamptz)`);
  const release = v.decision === 'release';
  await tx.execute(sql`
    UPDATE qc_inspections SET status = ${release ? 'approved' : 'rejected'},
      approved_by = ${release ? ctx.actor.userId : null}::uuid, approved_at = ${release ? iso(now) : null}::timestamptz WHERE id = ${id}::uuid`);
  const change = await setBatchStatus(tx, row.batchId, TARGET[v.decision], { actor: ctx.actor, source: 'system', ref: `qc_${v.decision}`, reason: v.reason, now }, ports);
  await ports.writeAudit(tx, {
    action: 'quality.inspection.decide', entityType: 'qc_inspection', entityId: id,
    summary: { number: row.number, batchNo: row.batchNo, decision: v.decision, batchFrom: change.from, batchTo: change.to }, reason: v.reason, actor: ctx.actor, at: now,
  });
  return (await getInspection(tx, id))!;
}
