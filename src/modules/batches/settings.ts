import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { batchSettingsSchema } from './lib/schema';
import { BATCH_SETTING_KEYS, DEFAULT_BATCH_SETTINGS } from './lib/settings-keys';

const shape = batchSettingsSchema.shape;

/** Batch settings shown on the Settings screen. Saved together through `saveBatchSettings` (validated and audited). */
export const settings: SettingDef[] = [
  defineSetting(BATCH_SETTING_KEYS.shifts, 'batches', 'json', shape.shifts, DEFAULT_BATCH_SETTINGS.shifts, 10),
  defineSetting(BATCH_SETTING_KEYS.label, 'batches', 'json', shape.label, DEFAULT_BATCH_SETTINGS.label, 20),
  defineSetting(BATCH_SETTING_KEYS.allowManualLots, 'batches', 'boolean', shape.allowManualLots, DEFAULT_BATCH_SETTINGS.allowManualLots, 30),
  defineSetting(BATCH_SETTING_KEYS.requireConsumptionBeforeOutput, 'batches', 'boolean', shape.requireConsumptionBeforeOutput, DEFAULT_BATCH_SETTINGS.requireConsumptionBeforeOutput, 40),
  defineSetting(BATCH_SETTING_KEYS.customFields, 'batches', 'json', shape.customFields, DEFAULT_BATCH_SETTINGS.customFields, 50),
];
