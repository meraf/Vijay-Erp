import { db } from '@/db/client';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, sql, type Executor } from '@/modules/inventory/server/sql';
import type { CompanyProfile, Locale } from '@/modules/print/lib/types';
import { LOCALES } from '@/modules/print/lib/types';
import { PRINT_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting, SettingsCache, SettingsError } from '@/modules/settings/server';
import { COMPANY_KEY, DEFAULT_COMPANY, auditView, cleanCompany, companySchema, readCompany, sameCompany, toCompanyProfile, type CompanyData } from '../lib/company';

export interface CompanyCtx { actor: { userId: string | null; label: string; can?: (permission: string) => boolean }; now?: Date; ip?: string | null; mutationId?: string | null }

interface Row { value: unknown; version: number }

/** The stored company data (defaults when nothing was saved yet) and its version (0 = never saved). */
export async function loadCompany(tx: Executor = db): Promise<{ company: CompanyData; version: number }> {
  const row = await one<Row>(tx, sql`SELECT value, version FROM app_settings WHERE key = ${COMPANY_KEY} AND scope = 'global' AND scope_id = ''`);
  return { company: readCompany(row?.value), version: row?.version ?? 0 };
}

/** Saves the company profile with an optimistic version check (`expectedVersion`), audited. */
export async function saveCompany(tx: Executor, input: unknown, expectedVersion: number, ctx: CompanyCtx): Promise<{ company: CompanyData; version: number; changed: boolean }> {
  if (!(ctx.actor.can?.('settings.manage') ?? false)) throw new SettingsError('permission_denied', { key: COMPANY_KEY }, 403);
  const parsed = companySchema.safeParse(input && typeof input === 'object' ? cleanCompany({ ...DEFAULT_COMPANY, ...(input as Partial<CompanyData>) }) : input);
  if (!parsed.success) throw new SettingsError('invalid_value', { keys: [COMPANY_KEY], fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '')))] });
  const now = ctx.now ?? new Date();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${COMPANY_KEY}))`);
  const current = await loadCompany(tx);
  if (current.version !== expectedVersion) throw new SettingsError('version_conflict', { key: COMPANY_KEY, version: current.version }, 409);
  if (current.version > 0 && sameCompany(current.company, parsed.data)) return { ...current, changed: false };
  await tx.execute(sql`
    INSERT INTO app_settings (key, scope, scope_id, value, version, updated_by, updated_at)
    VALUES (${COMPANY_KEY}, 'global', '', ${jsonb(parsed.data)}, 1, ${ctx.actor.userId}::uuid, ${now.toISOString()}::timestamptz)
    ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value, version = app_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
  await writeAudit(tx, {
    action: 'company.update', entityType: 'app_settings', entityId: COMPANY_KEY,
    before: auditView(current.company), after: auditView(parsed.data), summary: { key: COMPANY_KEY },
    actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
  });
  return { company: parsed.data, version: current.version + 1, changed: true };
}

const asLocale = (value: string): Locale => ((LOCALES as readonly string[]).includes(value) ? (value as Locale) : 'en');

/** The profile for PDF headers, exactly the `CompanyProfile` the print engine takes; undefined while no legal name exists. */
export async function getCompanyProfile(locale: string, tx: Executor = db, cache?: SettingsCache): Promise<CompanyProfile | undefined> {
  const { company } = await loadCompany(tx);
  const showLogo = await getSetting<boolean>(tx, PRINT_KEYS.showLogo, undefined, cache);
  return toCompanyProfile(company, { locale: asLocale(locale), showLogo });
}
