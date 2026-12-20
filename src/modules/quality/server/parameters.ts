import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkFormula } from '../lib/template';
import { parameterInputSchema, parameterUpdateSchema } from '../lib/schema';
import { QualityError, type Actor, type ParameterRow } from '../lib/types';
import { clean, iso, parse, requirePermission } from './common';

const COLS = sql.raw(`id, key, names, param_group AS "group", value_type AS "valueType", unit, decimals, formula, created_at::text AS "createdAt"`);
export const PARAMETER_COLS = COLS;

export const listParameters = (tx: Executor) => rows<ParameterRow>(tx, sql`SELECT ${COLS} FROM qc_parameters ORDER BY param_group, key`);
export const getParameter = (tx: Executor, id: string) => one<ParameterRow>(tx, sql`SELECT ${COLS} FROM qc_parameters WHERE id = ${id}::uuid`);

/** Keys a formula may refer to: every numeric or computed parameter except the one being defined. */
async function formulaKeys(tx: Executor, exceptKey: string): Promise<string[]> {
  const found = await rows<{ key: string }>(tx, sql`SELECT key FROM qc_parameters WHERE value_type IN ('numeric', 'computed') AND key <> ${exceptKey}`);
  return found.map((r) => r.key);
}

export async function createParameter(tx: Executor, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<ParameterRow> {
  requirePermission(ctx.actor, 'quality.templates');
  const v = parse(parameterInputSchema, input);
  const formula = clean(v.formula);
  if ((v.valueType === 'computed') !== (formula !== null)) throw new QualityError(formula ? 'formula_not_allowed' : 'formula_required');
  if (formula) {
    const issue = checkFormula(formula, await formulaKeys(tx, v.key));
    if (issue) throw new QualityError(issue);
  }
  if (await one(tx, sql`SELECT 1 FROM qc_parameters WHERE key = ${v.key}`)) throw new QualityError('parameter_key_taken', { key: v.key }, 409);
  const now = ctx.now ?? new Date();
  const id = newId();
  await tx.execute(sql`
    INSERT INTO qc_parameters (id, key, names, param_group, value_type, unit, decimals, formula, created_at)
    VALUES (${id}::uuid, ${v.key}, ${jsonb(v.names)}, ${v.group}, ${v.valueType}, ${clean(v.unit)}, ${v.decimals}, ${formula}, ${iso(now)}::timestamptz)`);
  const created = (await getParameter(tx, id))!;
  await ports.writeAudit(tx, { action: 'quality.parameter.create', entityType: 'qc_parameter', entityId: id, after: created, actor: ctx.actor, at: now });
  return created;
}

/** Key and value type never change (templates and results refer to them); names, group, unit, decimals and the formula of a computed parameter do. */
export async function updateParameter(tx: Executor, id: string, patch: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<ParameterRow> {
  requirePermission(ctx.actor, 'quality.templates');
  const v = parse(parameterUpdateSchema, patch);
  const before = await getParameter(tx, id);
  if (!before) throw new QualityError('parameter_not_found', {}, 404);
  let formula = before.formula;
  if (v.formula !== undefined) {
    formula = clean(v.formula);
    if (before.valueType !== 'computed') { if (formula) throw new QualityError('formula_not_allowed'); }
    else if (!formula) throw new QualityError('formula_required');
    else { const issue = checkFormula(formula, await formulaKeys(tx, before.key)); if (issue) throw new QualityError(issue); }
  }
  const now = ctx.now ?? new Date();
  await tx.execute(sql`
    UPDATE qc_parameters SET names = ${jsonb(v.names ?? before.names)}, param_group = ${v.group ?? before.group},
      unit = ${v.unit === undefined ? before.unit : clean(v.unit)}, decimals = ${v.decimals ?? before.decimals}, formula = ${formula}
    WHERE id = ${id}::uuid`);
  const after = (await getParameter(tx, id))!;
  await ports.writeAudit(tx, { action: 'quality.parameter.update', entityType: 'qc_parameter', entityId: id, before, after, actor: ctx.actor, at: now });
  return after;
}

/** A parameter that appears in a template version or has recorded results can no longer be removed. */
export async function deleteParameter(tx: Executor, id: string, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<void> {
  requirePermission(ctx.actor, 'quality.templates');
  const before = await getParameter(tx, id);
  if (!before) throw new QualityError('parameter_not_found', {}, 404);
  const used = await one(tx, sql`
    SELECT 1 FROM qc_inspection_values WHERE parameter_id = ${id}::uuid
    UNION ALL SELECT 1 FROM qc_template_versions WHERE parameters @> ${jsonb([{ parameterId: id }])} LIMIT 1`);
  if (used) throw new QualityError('parameter_in_use', { key: before.key }, 409);
  await tx.execute(sql`DELETE FROM qc_parameters WHERE id = ${id}::uuid`);
  await ports.writeAudit(tx, { action: 'quality.parameter.delete', entityType: 'qc_parameter', entityId: id, before, actor: ctx.actor, at: ctx.now ?? new Date() });
}
