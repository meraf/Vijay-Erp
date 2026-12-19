import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { DEFAULT_WEIGHBRIDGE_SETTINGS, WEIGHBRIDGE_SETTING_KEYS, weighbridgeSettingsSchema } from './lib/settings';

const shape = weighbridgeSettingsSchema.shape;
const K = WEIGHBRIDGE_SETTING_KEYS;
const D = DEFAULT_WEIGHBRIDGE_SETTINGS;

/** Weighbridge settings shown on the Settings screen. Saved together through `saveWeighbridgeSettings` (validated and audited). */
export const settings: SettingDef[] = [
  defineSetting(K.requireAllSlots, 'weighbridge', 'boolean', shape.requireAllSlots, D.requireAllSlots, 10),
  defineSetting(K.requireMinimumSlots, 'weighbridge', 'boolean', shape.requireMinimumSlots, D.requireMinimumSlots, 20),
  defineSetting(K.allocationToleranceKg, 'weighbridge', 'text', shape.allocationToleranceKg, D.allocationToleranceKg, 30),
  defineSetting(K.allowManualWeight, 'weighbridge', 'boolean', shape.allowManualWeight, D.allowManualWeight, 40),
  defineSetting(K.minWeightKg, 'weighbridge', 'text', shape.minWeightKg, D.minWeightKg, 50),
  defineSetting(K.maxWeightKg, 'weighbridge', 'text', shape.maxWeightKg, D.maxWeightKg, 60),
  defineSetting(K.plateThreshold, 'weighbridge', 'number', shape.plateThreshold, D.plateThreshold, 70),
  defineSetting(K.blockClose, 'weighbridge', 'json', shape.blockClose, D.blockClose, 80),
  defineSetting(K.autoFullscreen, 'weighbridge', 'boolean', z.boolean(), D.autoFullscreen, 90),
];
