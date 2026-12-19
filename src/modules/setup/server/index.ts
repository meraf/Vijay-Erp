import { loadCompany } from '@/modules/company/server';
import { hasContent } from '@/modules/company/lib/company';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { LOCALIZATION_KEYS, PRINT_KEYS } from '@/modules/settings/lib/schemas';
import { computeSetup, isConfirmable, type SetupFacts, type SetupStatus } from '../lib/steps';

export const CONFIRM_KEY = 'setup.confirmed';

export class SetupError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) { super(code); this.name = 'SetupError'; }
}

const keyList = (keys: readonly string[]) => sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb))::text[]`;

async function readConfirmed(tx: Executor): Promise<string[]> {
  const row = await one<{ value: { steps?: unknown } }>(tx, sql`SELECT value FROM app_settings WHERE key = ${CONFIRM_KEY} AND scope = 'global' AND scope_id = ''`);
  const steps = row?.value?.steps;
  return Array.isArray(steps) ? steps.filter((s): s is string => typeof s === 'string') : [];
}

/** Every number comes from a query; nothing is cached, so a step ticks the moment the data exists. */
export async function loadFacts(tx: Executor): Promise<SetupFacts> {
  const [company, flags, units, items, parties, changed, confirmed] = await Promise.all([
    loadCompany(tx),
    one<{ localization: boolean; print: boolean }>(tx, sql`SELECT
      EXISTS (SELECT 1 FROM app_settings WHERE scope = 'global' AND key = ANY(${keyList(Object.values(LOCALIZATION_KEYS))})) AS localization,
      EXISTS (SELECT 1 FROM app_settings WHERE scope = 'global' AND key = ANY(${keyList(Object.values(PRINT_KEYS))})) AS print`),
    one<{ base: string; custom: string }>(tx, sql`SELECT
      (SELECT count(*) FROM units WHERE code IN ('kg','pcs','m'))::text AS base,
      (SELECT count(*) FROM units WHERE is_system = false)::text AS custom`),
    rows<{ type: string; n: string }>(tx, sql`SELECT type, count(*)::text AS n FROM items WHERE is_active GROUP BY type`),
    one<{ total: string; suppliers: string; customers: string }>(tx, sql`SELECT count(*)::text AS total,
      count(*) FILTER (WHERE type IN ('supplier','both'))::text AS suppliers, count(*) FILTER (WHERE type IN ('customer','both'))::text AS customers
      FROM parties WHERE is_active`),
    one<{ n: string }>(tx, sql`SELECT count(DISTINCT entity_id)::text AS n FROM audit_log WHERE action = 'numbering.update'`),
    readConfirmed(tx),
  ]);
  const byType = Object.fromEntries(items.map((r) => [r.type, Number(r.n)]));
  return {
    companyNamed: hasContent(company.company.legalName),
    localizationSaved: flags?.localization ?? false,
    printSaved: flags?.print ?? false,
    baseUnits: Number(units?.base ?? 0),
    customUnits: Number(units?.custom ?? 0),
    items: { total: Object.values(byType).reduce((a, b) => a + b, 0), byType },
    parties: { total: Number(parties?.total ?? 0), suppliers: Number(parties?.suppliers ?? 0), customers: Number(parties?.customers ?? 0) },
    numberFormatsChanged: Number(changed?.n ?? 0),
    confirmed,
  };
}

export async function loadSetupStatus(tx: Executor): Promise<SetupStatus> {
  return computeSetup(await loadFacts(tx));
}

export interface SetupCtx { actor: { userId: string | null; label: string; can?: (permission: string) => boolean }; now?: Date; ip?: string | null; mutationId?: string | null }

/** An admin accepts the defaults of a step that has seeded values (localization, units, numbering, print). Audited. */
export async function confirmStep(tx: Executor, step: string, ctx: SetupCtx): Promise<SetupStatus> {
  if (!(ctx.actor.can?.('settings.manage') ?? false)) throw new SetupError('permission_denied', {}, 403);
  if (!isConfirmable(step)) throw new SetupError('step_not_confirmable', { step });
  const now = ctx.now ?? new Date();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${CONFIRM_KEY}))`);
  const current = await readConfirmed(tx);
  if (!current.includes(step)) {
    const steps = [...current, step];
    await tx.execute(sql`
      INSERT INTO app_settings (key, scope, scope_id, value, version, updated_by, updated_at)
      VALUES (${CONFIRM_KEY}, 'global', '', ${jsonb({ steps })}, 1, ${ctx.actor.userId}::uuid, ${now.toISOString()}::timestamptz)
      ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value, version = app_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
    await writeAudit(tx, {
      action: 'setup.confirm', entityType: 'app_settings', entityId: CONFIRM_KEY, summary: { step },
      actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
    });
  }
  return loadSetupStatus(tx);
}
