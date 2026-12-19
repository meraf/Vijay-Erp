import { db } from '@/db/client';
import type { Executor } from '@/modules/inventory/server/sql';
import type { Locale, PrintOptions } from '@/modules/print/lib/types';
import { LOCALES } from '@/modules/print/lib/types';
import { LOCALIZATION_KEYS, PRINT_KEYS } from '@/modules/settings/lib/schemas';
import { getSettingsBundle, SettingsCache } from '@/modules/settings/server';
import { getCompanyProfile } from './index';
import { buildPrintOptions, type PrintSettingValues } from '../lib/print-options';

const KEYS = [PRINT_KEYS.paper, PRINT_KEYS.marginMm, PRINT_KEYS.defaultCopies, PRINT_KEYS.copyLabelFirst, PRINT_KEYS.copyLabelSecond, LOCALIZATION_KEYS.timeZone] as const;

/**
 * Options for `renderPdf` from Settings -> Print / Localization and the company profile. Callers pass only what is
 * theirs (`documentNumber`, `copies` for one print, `watermark`); everything else is configured in the UI.
 */
export async function getPrintOptions(locale: string, overrides: Partial<PrintOptions> = {}, tx: Executor = db): Promise<PrintOptions> {
  const cache = new SettingsCache();
  const values = (await getSettingsBundle(tx, KEYS, undefined, cache)) as PrintSettingValues;
  const company = await getCompanyProfile(locale, tx, cache);
  const lang: Locale = (LOCALES as readonly string[]).includes(locale) ? (locale as Locale) : 'en';
  return buildPrintOptions(lang, values, company, overrides);
}

/** Same as `getPrintOptions` in the shape `renderReportPdf({ options })` takes (locale and time zone come from its context). */
export async function getReportPrintOptions(locale: string, tx: Executor = db): Promise<Omit<PrintOptions, 'locale' | 'timeZone'>> {
  const { locale: _locale, timeZone: _timeZone, ...rest } = await getPrintOptions(locale, {}, tx);
  return rest;
}
