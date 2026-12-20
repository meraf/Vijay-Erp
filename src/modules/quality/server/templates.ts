import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { EXAMPLE_NAMES, EXAMPLE_PARAMS, EXAMPLE_STANDARD_TEXT } from '../lib/example-template';
import { exampleTargetSchema, templateInputSchema, templateVersionSchema } from '../lib/schema';
import { checkFormula, validateLimit } from '../lib/template';
import { QualityError, type Actor, type FrozenParam, type ParameterRow, type TemplateRow, type TemplateVersionRow } from '../lib/types';
import { clean, iso, parse, requirePermission } from './common';
import { createParameter, PARAMETER_COLS } from './parameters';

const TEMPLATE_COLS = sql.raw(`t.id, t.names, t.item_id AS "itemId", t.category_id AS "categoryId", t.active,
  (SELECT max(v.version) FROM qc_template_versions v WHERE v.template_id = t.id)::int AS "latestVersion"`);
const VERSION_COLS = sql.raw(`id, template_id AS "templateId", version, standard_text AS "standardText", parameters, created_by AS "createdBy", created_at::text AS "createdAt"`);

type Line = { parameterId: string; comparison: FrozenParam['comparison']; limitMin?: string | null; limitMax?: string | null; expectedText?: string | null };

/** Turns the lines of the form into the frozen list stored in a version: checks every limit and every formula against the lines. */
export async function freezeLines(tx: Executor, lines: readonly Line[]): Promise<FrozenParam[]> {
  const ids = lines.map((l) => l.parameterId);
  if (new Set(ids).size !== ids.length) throw new QualityError('duplicate_parameter');
  const found = await rows<ParameterRow>(tx, sql`SELECT ${PARAMETER_COLS} FROM qc_parameters WHERE id IN (SELECT jsonb_array_elements_text(${jsonb(ids)})::uuid)`);
  const byId = new Map(found.map((p) => [p.id, p]));
  const keys = lines.map((l) => byId.get(l.parameterId)?.key);
  const frozen = lines.map((l, index): FrozenParam => {
    const p = byId.get(l.parameterId);
    if (!p) throw new QualityError('parameter_not_found', { parameterId: l.parameterId }, 404);
    const limit = {
      comparison: l.comparison, limitMin: l.comparison === 'min' || l.comparison === 'range' || (l.comparison === 'equals' && p.valueType !== 'text' && p.valueType !== 'pass_fail') ? clean(l.limitMin) : null,
      limitMax: l.comparison === 'max' || l.comparison === 'range' ? clean(l.limitMax) : null,
      expectedText: l.comparison === 'reported_only' || l.comparison === 'equals' ? clean(l.expectedText) : null,
    };
    if (p.valueType === 'computed' && !p.formula) throw new QualityError('formula_required', { key: p.key });
    const issue = validateLimit(p.valueType, limit);
    if (issue) throw new QualityError(issue, { key: p.key });
    return {
      parameterId: p.id, key: p.key, names: p.names, group: p.group, valueType: p.valueType, unit: p.unit, decimals: p.decimals, formula: p.formula,
      comparison: limit.comparison, limitMin: limit.limitMin, limitMax: limit.limitMax, expectedText: limit.expectedText, sort: (index + 1) * 10,
    };
  });
  for (const p of frozen) {
    if (p.valueType !== 'computed') continue;
    if (checkFormula(p.formula!, keys.filter((k): k is string => !!k && k !== p.key))) throw new QualityError('formula_input_missing', { key: p.key });
  }
  return frozen;
}

export async function listTemplates(tx: Executor, filter: { itemId?: string; categoryId?: string; activeOnly?: boolean } = {}) {
  return rows<TemplateRow>(tx, sql`
    SELECT ${TEMPLATE_COLS} FROM qc_templates t
    WHERE (${!filter.itemId} OR t.item_id = ${filter.itemId ?? null}::uuid) AND (${!filter.categoryId} OR t.category_id = ${filter.categoryId ?? null}::uuid)
      AND (${!filter.activeOnly} OR t.active)
    ORDER BY t.names->>'en'`);
}
export const getTemplate = (tx: Executor, id: string) => one<TemplateRow>(tx, sql`SELECT ${TEMPLATE_COLS} FROM qc_templates t WHERE t.id = ${id}::uuid`);
export const listTemplateVersions = (tx: Executor, templateId: string) =>
  rows<TemplateVersionRow>(tx, sql`SELECT ${VERSION_COLS} FROM qc_template_versions WHERE template_id = ${templateId}::uuid ORDER BY version DESC`);
export const getTemplateVersion = (tx: Executor, versionId: string) => one<TemplateVersionRow>(tx, sql`SELECT ${VERSION_COLS} FROM qc_template_versions WHERE id = ${versionId}::uuid`);
export const getLatestVersion = (tx: Executor, templateId: string) =>
  one<TemplateVersionRow>(tx, sql`SELECT ${VERSION_COLS} FROM qc_template_versions WHERE template_id = ${templateId}::uuid ORDER BY version DESC LIMIT 1`);

/** The active template for a finished product: one made for the item itself wins over one made for its category. */
export async function findTemplateForBatch(tx: Executor, batchId: string): Promise<TemplateRow | undefined> {
  return one<TemplateRow>(tx, sql`
    SELECT ${TEMPLATE_COLS} FROM qc_templates t
    JOIN production_batches b ON b.id = ${batchId}::uuid JOIN items i ON i.id = b.product_item_id
    WHERE t.active AND (t.item_id = i.id OR t.category_id = i.category_id)
    ORDER BY (t.item_id IS NOT NULL) DESC, t.names->>'en' LIMIT 1`);
}

async function insertVersion(tx: Executor, templateId: string, version: number, standardText: string, frozen: FrozenParam[], actor: Actor, now: Date): Promise<string> {
  const id = newId();
  await tx.execute(sql`
    INSERT INTO qc_template_versions (id, template_id, version, standard_text, parameters, created_by, created_at)
    VALUES (${id}::uuid, ${templateId}::uuid, ${version}, ${standardText}, ${jsonb(frozen)}, ${actor.userId}::uuid, ${iso(now)}::timestamptz)`);
  return id;
}

async function assertTargetFree(tx: Executor, target: { itemId?: string | null; categoryId?: string | null }, exceptId: string | null) {
  const taken = await one(tx, sql`
    SELECT 1 FROM qc_templates WHERE active AND (id <> ${exceptId}::uuid OR ${exceptId === null})
      AND ((${target.itemId ?? null}::uuid IS NOT NULL AND item_id = ${target.itemId ?? null}::uuid) OR (${target.categoryId ?? null}::uuid IS NOT NULL AND category_id = ${target.categoryId ?? null}::uuid))`);
  if (taken) throw new QualityError('template_target_taken', {}, 409);
}

export async function createTemplate(tx: Executor, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<{ template: TemplateRow; version: TemplateVersionRow }> {
  requirePermission(ctx.actor, 'quality.templates');
  const v = parse(templateInputSchema, input);
  if (Number(Boolean(v.itemId)) + Number(Boolean(v.categoryId)) !== 1) throw new QualityError('template_target_required');
  await assertTargetFree(tx, v, null);
  const frozen = await freezeLines(tx, v.lines);
  const now = ctx.now ?? new Date();
  const id = newId();
  await tx.execute(sql`INSERT INTO qc_templates (id, names, item_id, category_id, active) VALUES (${id}::uuid, ${jsonb(v.names)}, ${v.itemId ?? null}::uuid, ${v.categoryId ?? null}::uuid, true)`);
  const versionId = await insertVersion(tx, id, 1, v.standardText, frozen, ctx.actor, now);
  await ports.writeAudit(tx, { action: 'quality.template.create', entityType: 'qc_template', entityId: id, after: { names: v.names, itemId: v.itemId ?? null, categoryId: v.categoryId ?? null, version: 1, parameters: frozen.map((p) => p.key) }, actor: ctx.actor, at: now });
  return { template: (await getTemplate(tx, id))!, version: (await getTemplateVersion(tx, versionId))! };
}

/** Editing a template never changes an old version: it adds version n+1. Inspections already started keep the version they were created with. */
export async function addTemplateVersion(tx: Executor, templateId: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<{ template: TemplateRow; version: TemplateVersionRow }> {
  requirePermission(ctx.actor, 'quality.templates');
  const v = parse(templateVersionSchema, input);
  const locked = await one<{ names: TemplateRow['names']; active: boolean; itemId: string | null; categoryId: string | null }>(tx, sql`
    SELECT names, active, item_id AS "itemId", category_id AS "categoryId" FROM qc_templates WHERE id = ${templateId}::uuid FOR UPDATE`);
  if (!locked) throw new QualityError('template_not_found', {}, 404);
  const active = v.active ?? locked.active;
  if (active && !locked.active) await assertTargetFree(tx, locked, templateId);
  const frozen = await freezeLines(tx, v.lines);
  const now = ctx.now ?? new Date();
  const last = await one<{ version: number }>(tx, sql`SELECT max(version)::int AS version FROM qc_template_versions WHERE template_id = ${templateId}::uuid`);
  const next = (last?.version ?? 0) + 1;
  await tx.execute(sql`UPDATE qc_templates SET names = ${jsonb(v.names ?? locked.names)}, active = ${active} WHERE id = ${templateId}::uuid`);
  const versionId = await insertVersion(tx, templateId, next, v.standardText, frozen, ctx.actor, now);
  await ports.writeAudit(tx, { action: 'quality.template.version', entityType: 'qc_template', entityId: templateId, before: { version: last?.version ?? null, active: locked.active }, after: { version: next, active, parameters: frozen.map((p) => p.key) }, actor: ctx.actor, at: now });
  return { template: (await getTemplate(tx, templateId))!, version: (await getTemplateVersion(tx, versionId))! };
}

/** Switches a template on or off without a new version. Off: new inspections no longer use it; old ones are untouched. */
export async function setTemplateActive(tx: Executor, templateId: string, active: boolean, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<TemplateRow> {
  requirePermission(ctx.actor, 'quality.templates');
  const t = await one<{ active: boolean; itemId: string | null; categoryId: string | null }>(tx, sql`SELECT active, item_id AS "itemId", category_id AS "categoryId" FROM qc_templates WHERE id = ${templateId}::uuid FOR UPDATE`);
  if (!t) throw new QualityError('template_not_found', {}, 404);
  if (active && !t.active) await assertTargetFree(tx, t, templateId);
  await tx.execute(sql`UPDATE qc_templates SET active = ${active} WHERE id = ${templateId}::uuid`);
  await ports.writeAudit(tx, { action: 'quality.template.active', entityType: 'qc_template', entityId: templateId, before: { active: t.active }, after: { active }, actor: ctx.actor, at: ctx.now ?? new Date() });
  return (await getTemplate(tx, templateId))!;
}

/**
 * Creates the example B500B 16 mm template for one finished product (or category). Parameters that already exist with the same key and
 * type are reused; a key with a different type or formula stops the import. Clearly labelled as an example, never as standard compliance.
 */
export async function importExampleTemplate(tx: Executor, target: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts) {
  requirePermission(ctx.actor, 'quality.templates');
  const t = parse(exampleTargetSchema, target);
  const lines: Line[] = [];
  for (const ex of EXAMPLE_PARAMS) {
    let existing = await one<ParameterRow>(tx, sql`SELECT ${PARAMETER_COLS} FROM qc_parameters WHERE key = ${ex.key}`);
    if (existing && (existing.valueType !== ex.valueType || (existing.formula ?? null) !== ex.formula)) throw new QualityError('example_key_conflict', { key: ex.key }, 409);
    existing ??= await createParameter(tx, { key: ex.key, names: ex.names, group: ex.group, valueType: ex.valueType, unit: ex.unit, decimals: ex.decimals, formula: ex.formula }, ctx, ports);
    lines.push({ parameterId: existing.id, comparison: ex.comparison, limitMin: ex.limitMin, limitMax: ex.limitMax, expectedText: ex.expectedText });
  }
  return createTemplate(tx, { names: EXAMPLE_NAMES, itemId: t.itemId ?? null, categoryId: t.categoryId ?? null, standardText: EXAMPLE_STANDARD_TEXT, lines }, ctx, ports);
}
