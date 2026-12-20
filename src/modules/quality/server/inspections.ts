import { newId } from '@/lib/ids';
import { setBatchStatus } from '@/modules/batches/server';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { createInspectionSchema, saveValuesSchema } from '../lib/schema';
import { judgeSamples, type SampleInput } from '../lib/template';
import {
  FAIL_NOTIFY_ROLES, MAX_SAMPLES, QualityError, type Actor, type FrozenParam, type InspectionDetail, type InspectionRow, type InspectionStatus, type InspectionValueRow, type Overall,
} from '../lib/types';
import { clean, iso, parse, requirePermission } from './common';
import { findTemplateForBatch, getLatestVersion, getTemplate } from './templates';

const INSPECTION_COLS = sql.raw(`q.id, q.number, q.batch_id AS "batchId", q.template_version_id AS "templateVersionId", q.sample_refs AS "sampleRefs", q.status, q.overall,
  q.entered_by AS "enteredBy", q.submitted_at::text AS "submittedAt", q.approved_by AS "approvedBy", q.approved_at::text AS "approvedAt", q.created_at::text AS "createdAt"`);

export async function listInspections(tx: Executor, f: { batchId?: string; status?: InspectionStatus; overall?: Overall; search?: string; limit?: number; offset?: number } = {}) {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
  const search = f.search?.trim() ? `%${f.search.trim().replace(/[\\%_]/g, '\\$&')}%` : null;
  const where = sql`
    WHERE (${!f.batchId} OR q.batch_id = ${f.batchId ?? null}::uuid) AND (${!f.status} OR q.status = ${f.status ?? null}) AND (${!f.overall} OR q.overall = ${f.overall ?? null})
      AND (${search === null} OR q.number ILIKE ${search} OR b.batch_no ILIKE ${search})`;
  const items = await rows<InspectionRow & { batchNo: string; productItemId: string }>(tx, sql`
    SELECT ${INSPECTION_COLS}, b.batch_no AS "batchNo", b.product_item_id AS "productItemId" FROM qc_inspections q JOIN production_batches b ON b.id = q.batch_id
    ${where} ORDER BY q.created_at DESC, q.id DESC LIMIT ${limit} OFFSET ${Math.max(f.offset ?? 0, 0)}`);
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM qc_inspections q JOIN production_batches b ON b.id = q.batch_id ${where}`);
  return { items, total: total?.n ?? 0 };
}

export async function getInspection(tx: Executor, id: string): Promise<InspectionDetail | undefined> {
  const head = await one<InspectionRow & { batchNo: string; templateId: string; templateVersion: number; standardText: string; parameters: FrozenParam[] }>(tx, sql`
    SELECT ${INSPECTION_COLS}, b.batch_no AS "batchNo", v.template_id AS "templateId", v.version AS "templateVersion", v.standard_text AS "standardText", v.parameters
    FROM qc_inspections q JOIN production_batches b ON b.id = q.batch_id JOIN qc_template_versions v ON v.id = q.template_version_id WHERE q.id = ${id}::uuid`);
  if (!head) return undefined;
  const values = await rows<InspectionValueRow>(tx, sql`
    SELECT iv.id, iv.inspection_id AS "inspectionId", iv.parameter_id AS "parameterId", p.key, iv.sample_no AS "sampleNo", iv.raw_value AS "rawValue", iv.numeric_value::text AS "numericValue", iv.result
    FROM qc_inspection_values iv JOIN qc_parameters p ON p.id = iv.parameter_id WHERE iv.inspection_id = ${id}::uuid ORDER BY iv.sample_no, p.key`);
  const decisions = await rows<InspectionDetail['decisions'][number]>(tx, sql`
    SELECT id, decision, reason, decided_by AS "decidedBy", decided_at::text AS "decidedAt" FROM qc_decisions WHERE inspection_id = ${id}::uuid ORDER BY decided_at`);
  return { ...head, values, decisions, missing: missingOf(head.parameters, values) };
}

/** What a draft still lacks: every parameter that is not `reported_only` needs a value in every sample. */
function missingOf(params: readonly FrozenParam[], values: readonly InspectionValueRow[]): { sampleNo: number; key: string }[] {
  const samples = [...new Set(values.map((v) => v.sampleNo))].sort((a, b) => a - b);
  const have = new Set(values.map((v) => `${v.sampleNo}:${v.key}`));
  return samples.flatMap((sampleNo) => params.filter((p) => p.comparison !== 'reported_only' && !have.has(`${sampleNo}:${p.key}`)).map((p) => ({ sampleNo, key: p.key })));
}

/** Replaces the values of a draft with the judged samples; returns the overall result. */
async function storeValues(tx: Executor, inspectionId: string, params: readonly FrozenParam[], samples: readonly SampleInput[], sampleRefs: string | null | undefined) {
  const judged = judgeSamples(params, samples);
  await tx.execute(sql`DELETE FROM qc_inspection_values WHERE inspection_id = ${inspectionId}::uuid`);
  for (const v of judged.values) {
    await tx.execute(sql`
      INSERT INTO qc_inspection_values (id, inspection_id, parameter_id, raw_value, numeric_value, result, sample_no)
      VALUES (${newId()}::uuid, ${inspectionId}::uuid, ${v.parameterId}::uuid, ${v.rawValue}, ${v.numericValue}::numeric, ${v.result}, ${v.sampleNo})`);
  }
  await tx.execute(sql`UPDATE qc_inspections SET overall = ${judged.overall}, sample_refs = ${sampleRefs === undefined ? sql`sample_refs` : clean(sampleRefs)} WHERE id = ${inspectionId}::uuid`);
  return judged;
}

export async function createInspection(tx: Executor, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<InspectionDetail> {
  requirePermission(ctx.actor, 'quality.enter');
  const v = parse(createInspectionSchema, input);
  if (!ctx.actor.userId) throw new QualityError('permission_denied', {}, 403);
  if (v.id) {
    const seen = await one(tx, sql`SELECT 1 FROM qc_inspections WHERE id = ${v.id}::uuid`);
    if (seen) return (await getInspection(tx, v.id))!; // replay of the same request
  }
  const batch = await one<{ id: string; batchNo: string; status: string }>(tx, sql`SELECT id, batch_no AS "batchNo", status FROM production_batches WHERE id = ${v.batchId}::uuid FOR UPDATE`);
  if (!batch) throw new QualityError('batch_not_found', {}, 404);
  if (batch.status !== 'awaiting_qc') throw new QualityError('batch_not_awaiting_qc', { status: batch.status }, 409);
  const open = await one(tx, sql`SELECT 1 FROM qc_inspections WHERE batch_id = ${v.batchId}::uuid AND status IN ('entered', 'submitted')`);
  if (open) throw new QualityError('inspection_open_exists', {}, 409);
  const template = v.templateId ? await getTemplate(tx, v.templateId) : await findTemplateForBatch(tx, v.batchId);
  if (!template) throw new QualityError(v.templateId ? 'template_not_found' : 'no_template', {}, v.templateId ? 404 : 409);
  if (!template.active) throw new QualityError('template_inactive', {}, 409);
  const version = (await getLatestVersion(tx, template.id))!;
  const now = ctx.now ?? new Date();
  const id = v.id ?? newId();
  const number = await ports.allocateNumber(tx, 'qc_inspection', now);
  await tx.execute(sql`
    INSERT INTO qc_inspections (id, number, batch_id, template_version_id, sample_refs, status, overall, entered_by, created_at)
    VALUES (${id}::uuid, ${number}, ${v.batchId}::uuid, ${version.id}::uuid, ${clean(v.sampleRefs)}, 'entered', 'pending', ${ctx.actor.userId}::uuid, ${iso(now)}::timestamptz)`);
  if (v.samples.length > 0) await storeValues(tx, id, version.parameters, v.samples, undefined);
  await ports.writeAudit(tx, { action: 'quality.inspection.create', entityType: 'qc_inspection', entityId: id, summary: { number, batchNo: batch.batchNo, template: template.id, version: version.version }, actor: ctx.actor, at: now });
  return (await getInspection(tx, id))!;
}

/** Saves a draft (all samples together). Blank values are allowed until the inspection is submitted. */
export async function saveInspectionValues(tx: Executor, inspectionId: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<InspectionDetail> {
  requirePermission(ctx.actor, 'quality.enter');
  const v = parse(saveValuesSchema, input);
  const nos = v.samples.map((s) => s.sampleNo);
  if (new Set(nos).size !== nos.length || nos.length > MAX_SAMPLES) throw new QualityError('duplicate_sample');
  const head = await one<{ status: InspectionStatus; number: string; parameters: FrozenParam[] }>(tx, sql`
    SELECT q.status, q.number, v.parameters FROM qc_inspections q JOIN qc_template_versions v ON v.id = q.template_version_id WHERE q.id = ${inspectionId}::uuid FOR UPDATE OF q`);
  if (!head) throw new QualityError('inspection_not_found', {}, 404);
  if (head.status !== 'entered') throw new QualityError('inspection_locked', { status: head.status }, 409);
  const judged = await storeValues(tx, inspectionId, head.parameters, v.samples, v.sampleRefs);
  await ports.writeAudit(tx, { action: 'quality.inspection.values', entityType: 'qc_inspection', entityId: inspectionId, summary: { number: head.number, samples: nos.length, values: judged.values.length, overall: judged.overall }, actor: ctx.actor, at: ctx.now ?? new Date() });
  return (await getInspection(tx, inspectionId))!;
}

/**
 * Submits for review. Needs a complete set of values. A failed result puts the batch on hold at once (system source, so no override
 * permission is needed) and tells the lab and the QC manager.
 */
export async function submitInspection(tx: Executor, inspectionId: string, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<InspectionDetail> {
  requirePermission(ctx.actor, 'quality.enter');
  const head = await one<{ status: InspectionStatus; number: string; batchId: string; batchNo: string; parameters: FrozenParam[] }>(tx, sql`
    SELECT q.status, q.number, q.batch_id AS "batchId", b.batch_no AS "batchNo", v.parameters
    FROM qc_inspections q JOIN production_batches b ON b.id = q.batch_id JOIN qc_template_versions v ON v.id = q.template_version_id
    WHERE q.id = ${inspectionId}::uuid FOR UPDATE OF q`);
  if (!head) throw new QualityError('inspection_not_found', {}, 404);
  if (head.status !== 'entered') throw new QualityError('inspection_locked', { status: head.status }, 409);
  const stored = (await getInspection(tx, inspectionId))!;
  if (stored.values.length === 0 || stored.missing.length > 0) throw new QualityError('values_incomplete', { missing: stored.missing.slice(0, 20) });
  const overall: Overall = judgeStored(stored);
  const now = ctx.now ?? new Date();
  await tx.execute(sql`UPDATE qc_inspections SET status = 'submitted', overall = ${overall}, submitted_at = ${iso(now)}::timestamptz WHERE id = ${inspectionId}::uuid`);
  await ports.writeAudit(tx, { action: 'quality.inspection.submit', entityType: 'qc_inspection', entityId: inspectionId, summary: { number: head.number, batchNo: head.batchNo, overall }, actor: ctx.actor, at: now });
  if (overall === 'fail') {
    const batch = await one<{ status: string }>(tx, sql`SELECT status FROM production_batches WHERE id = ${head.batchId}::uuid`);
    if (batch?.status === 'awaiting_qc') await setBatchStatus(tx, head.batchId, 'on_hold', { actor: ctx.actor, source: 'system', ref: 'qc_failed', reason: head.number, now }, ports);
    for (const roleKey of FAIL_NOTIFY_ROLES) {
      await ports.notifyRole(tx, {
        roleKey, at: now, severity: 'critical', titleKey: 'quality.notify.failedTitle', bodyKey: 'quality.notify.failedBody',
        params: { number: head.number, batchNo: head.batchNo, batchId: head.batchId }, link: `/quality/inspections/${inspectionId}`, dedupeKey: `qc_failed:${inspectionId}:${roleKey}`,
      });
    }
  }
  return (await getInspection(tx, inspectionId))!;
}

const judgeStored = (d: InspectionDetail): Overall => (d.values.some((x) => x.result === 'fail') ? 'fail' : 'pass');
