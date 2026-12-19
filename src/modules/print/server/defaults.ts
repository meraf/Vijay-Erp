import { PRINT_KEYS } from '@/modules/settings/lib/schemas';
import { getSettingsBundle } from '@/modules/settings/server';
import type { Executor } from '@/modules/inventory/server/sql';
import { documentLocaleSettingSchema, PRINT_DIALOG_KEYS } from '../lib/schemas';
import type { PrintDefaults } from '../lib/dialog-logic';

/** What the print dialog starts with, from Settings -> Print. */
export async function loadPrintDefaults(tx: Executor): Promise<PrintDefaults> {
  const v = await getSettingsBundle(tx, [PRINT_KEYS.paper, PRINT_KEYS.defaultCopies, PRINT_DIALOG_KEYS.documentLocale]);
  const locale = documentLocaleSettingSchema.safeParse(v[PRINT_DIALOG_KEYS.documentLocale]);
  return {
    copies: Number(v[PRINT_KEYS.defaultCopies]) === 2 ? 2 : 1,
    paper: v[PRINT_KEYS.paper] === 'Letter' ? 'LETTER' : 'A4',
    documentLocale: locale.success ? locale.data : 'ui',
  };
}
