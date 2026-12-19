import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { documentLocaleSettingSchema, PRINT_DIALOG_KEYS } from './lib/schemas';

/** Paper, margins, copies and labels live in the settings module; this adds the dialog's document language. */
export const settings: SettingDef[] = [
  defineSetting(PRINT_DIALOG_KEYS.documentLocale, 'print', 'select', documentLocaleSettingSchema, 'ui', 35, { options: ['ui', 'en', 'hi', 'am', 'om'] }),
];
