import { z } from 'zod';
import { serverEnv } from '@/config/env';
import { newId } from '@/lib/ids';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { computePay, PayrollError, type PayComponent } from '../lib/engine';
import { bankAccount } from '../lib/bank';
import { encryptBank } from './bank-crypto';

type Ctx = { actor: { userId: string | null; label: string; can?: (p: string) => boolean }; now?: Date };
const num = z.string().regex(/^\d+(\.\d+)?$/);
const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), s.optional());
const names = z.object({ en: z.string().trim().min(1).max(80), hi: z.string().max(80).default(''), am: z.string().max(80).default(''), om: z.string().max(80).default('') });
const component = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), names, kind: z.enum(['earning', 'deduction', 'employer_contribution', 'advance_recovery']),
  calc: z.enum(['basic', 'hours', 'per_day', 'fixed', 'percent_of', 'slab', 'formula']), ref: opt(z.string().max(40)), formula: opt(z.string().max(500)),
  rate: opt(num), amount: opt(num), min: opt(num), max: opt(num),
  slabs: z.array(z.object({ upTo: num.nullable(), percent: num })).max(30).optional(),
  taxable: z.boolean().default(true), sort: z.number().int().min(0).max(10_000),
}).refine((c) => c.calc !== 'slab' || !!c.slabs?.length, { path: ['slabs'], message: 'slabs_required' })
  .refine((c) => (c.slabs ?? []).every((s, i, all) => (s.upTo === null ? i === all.length - 1 : i === 0 || Number(s.upTo) > Number(all[i - 1]!.upTo))), { path: ['slabs'], message: 'slabs_order' });
const components = z.array(component).min(1).max(60).refine((list) => new Set(list.map((c) => c.key)).size === list.length, { message: 'duplicate_key' });

export const versionInput = z.object({ ruleSetId: opt(z.uuid()), names: names.optional(), effectiveFrom: z.iso.date(), components })
  .refine((v) => !!v.ruleSetId || !!v.names, { path: ['names'], message: 'required' });
export const previewInput = z.object({
  components, payType: z.enum(['hourly', 'daily', 'monthly']), baseRate: num, payableDays: num, periodDays: num, hoursPerDay: num,
  overtimeMinutes: z.number().int().min(0).max(100_000).default(0),
});
export const profilesInput = z.object({
  employeeIds: z.array(z.uuid()).min(1).max(500), effectiveFrom: z.iso.date(), payType: z.enum(['hourly', 'daily', 'monthly']), baseRate: num,
  ruleSetId: z.uuid(), overrides: z.record(z.string(), z.object({ amount: num.optional(), rate: num.optional() })).default({}),
  bankDetails: opt(bankAccount),
});

/** Runs the engine on the draft, so unknown references and bad formulas are refused before saving. */
export function preview(i: z.output<typeof previewInput>) {
  return computePay({
    payType: i.payType, baseRate: i.baseRate, hoursPerDay: i.hoursPerDay, payableDays: i.payableDays, periodDays: i.periodDays,
    minutes: { regular: Math.round(Number(i.payableDays) * Number(i.hoursPerDay) * 60), overtime: i.overtimeMinutes, night: 0, weekend: 0, holiday: 0 },
    components: i.components as PayComponent[], advanceBalance: '0', rounding: { mode: 'half_up', places: 2 },
  });
}

export function listRules(tx: Executor) {
  return rows(tx, sql`SELECT s.id, s.names, COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'effectiveFrom', v.effective_from::text, 'components',
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', c.key, 'names', c.names, 'kind', c.kind, 'calc', c.calculation, 'ref', c.base_ref, 'formula', c.formula,
        'rate', c.rate::text, 'amount', c.amount::text, 'min', c.min_amount::text, 'max', c.max_amount::text, 'slabs', c.slabs, 'taxable', c.taxable, 'sort', c.sort) ORDER BY c.sort), '[]')
       FROM pay_components c WHERE c.version_id = v.id)) ORDER BY v.effective_from DESC) FROM pay_rule_versions v WHERE v.rule_set_id = s.id), '[]') AS versions
    FROM pay_rule_sets s WHERE s.active ORDER BY s.names->>'en'`);
}

/** Versions are never edited: a change is a new version with its own effective date. */
export async function saveVersion(tx: Executor, input: z.output<typeof versionInput>, ctx: Ctx) {
  preview({ components: input.components, payType: 'monthly', baseRate: '100000', payableDays: '26', periodDays: '30', hoursPerDay: '8', overtimeMinutes: 60 });
  let setId = input.ruleSetId;
  if (!setId) {
    setId = newId();
    await tx.execute(sql`INSERT INTO pay_rule_sets (id, names) VALUES (${setId}::uuid, ${jsonb(input.names)})`);
  }
  if (await one(tx, sql`SELECT 1 AS x FROM pay_rule_versions WHERE rule_set_id = ${setId}::uuid AND effective_from = ${input.effectiveFrom}::date`)) throw new PayrollError('version_exists');
  const id = newId();
  await tx.execute(sql`INSERT INTO pay_rule_versions (id, rule_set_id, effective_from) VALUES (${id}::uuid, ${setId}::uuid, ${input.effectiveFrom}::date)`);
  for (const c of input.components) {
    await tx.execute(sql`INSERT INTO pay_components (id, version_id, key, names, kind, calculation, base_ref, formula, rate, amount, min_amount, max_amount, slabs, taxable, sort)
      VALUES (${newId()}::uuid, ${id}::uuid, ${c.key}, ${jsonb(c.names)}, ${c.kind}, ${c.calc}, ${c.ref ?? null}, ${c.formula ?? null}, ${c.rate ?? null}::numeric,
        ${c.amount ?? null}::numeric, ${c.min ?? null}::numeric, ${c.max ?? null}::numeric, ${c.slabs ? jsonb(c.slabs) : null}, ${c.taxable}, ${c.sort})`);
  }
  await writeAudit(tx, { action: 'payroll.rules.version', entityType: 'pay_rule_version', entityId: id, actor: ctx.actor, at: ctx.now ?? new Date(), after: input });
  return { id, ruleSetId: setId };
}

/** Every active employee with the latest profile. Bank details never leave the server. */
export function listProfiles(tx: Executor) {
  return rows(tx, sql`SELECT e.id, e.code, e.names, p.effective_from::text AS "effectiveFrom", p.pay_type AS "payType", p.base_rate::text AS "baseRate",
      p.rule_set_id AS "ruleSetId", p.bank_details_encrypted IS NOT NULL AS "hasBank"
    FROM employees e LEFT JOIN LATERAL (SELECT * FROM employee_pay_profiles WHERE employee_id = e.id ORDER BY effective_from DESC LIMIT 1) p ON true
    WHERE e.status = 'active' ORDER BY e.code`);
}

export async function saveProfiles(tx: Executor, input: z.output<typeof profilesInput>, ctx: Ctx) {
  const { employeeIds, bankDetails, overrides, ...rest } = input;
  if (bankDetails && ctx.actor.can?.('payroll.bank_details') !== true) throw new PayrollError('bank_forbidden');
  if (bankDetails && employeeIds.length > 1) throw new PayrollError('bank_single_only');
  if (!(await one(tx, sql`SELECT 1 AS x FROM pay_rule_versions WHERE rule_set_id = ${input.ruleSetId}::uuid`))) throw new PayrollError('rule_set_not_found');
  for (const employeeId of employeeIds) {
    if (!(await one(tx, sql`SELECT 1 AS x FROM employees WHERE id = ${employeeId}::uuid AND status = 'active'`))) throw new PayrollError('employee_not_found');
    // Blank bank details or overrides keep the previous ones.
    const previous = await one<{ bank: string | null; overrides: typeof overrides }>(tx, sql`SELECT component_overrides AS overrides, bank_details_encrypted AS bank FROM employee_pay_profiles WHERE employee_id = ${employeeId}::uuid ORDER BY effective_from DESC LIMIT 1`);
    const bank = bankDetails ? encryptBank(JSON.stringify(bankDetails), employeeId, serverEnv().APP_SECRET) : (previous?.bank ?? null);
    await tx.execute(sql`INSERT INTO employee_pay_profiles (id, employee_id, effective_from, pay_type, base_rate, component_overrides, rule_set_id, bank_details_encrypted)
      VALUES (${newId()}::uuid, ${employeeId}::uuid, ${input.effectiveFrom}::date, ${input.payType}, ${input.baseRate}::numeric, ${jsonb(Object.keys(overrides).length ? overrides : (previous?.overrides ?? {}))}, ${input.ruleSetId}::uuid, ${bank})
      ON CONFLICT (employee_id, effective_from) DO UPDATE SET pay_type = EXCLUDED.pay_type, base_rate = EXCLUDED.base_rate,
        component_overrides = EXCLUDED.component_overrides, rule_set_id = EXCLUDED.rule_set_id, bank_details_encrypted = EXCLUDED.bank_details_encrypted`);
    await writeAudit(tx, { action: 'payroll.profile.save', entityType: 'employee', entityId: employeeId, actor: ctx.actor, at: ctx.now ?? new Date(), after: { ...rest, overrides, bankChanged: !!bankDetails } });
  }
  return { saved: employeeIds.length };
}
