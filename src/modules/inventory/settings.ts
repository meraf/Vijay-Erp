import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { DEFAULT_SETTINGS, SETTING_KEYS } from './lib/types';

/**
 * Inventory settings shown on the Settings screen. Same keys, values and defaults `loadSettings` reads.
 * The decimals setting sits in the Localization tab because it is a display choice.
 */
export const settings: SettingDef[] = [
  defineSetting(SETTING_KEYS.negativeStockPolicy, 'inventory', 'select', z.enum(['deny', 'warn', 'allow']), DEFAULT_SETTINGS.negativeStockPolicy, 10, { options: ['deny', 'warn', 'allow'] }),
  defineSetting(SETTING_KEYS.lotStrategy, 'inventory', 'select', z.enum(['fifo', 'explicit']), DEFAULT_SETTINGS.lotStrategy, 20, { options: ['fifo', 'explicit'] }),
  defineSetting(SETTING_KEYS.scrapRequiresWeighbridge, 'inventory', 'boolean', z.boolean(), DEFAULT_SETTINGS.scrapRequiresWeighbridge, 30),
  defineSetting(SETTING_KEYS.quantityDecimals, 'localization', 'select', z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), DEFAULT_SETTINGS.quantityDecimals, 40, { options: ['0', '1', '2', '3'] }),
];
