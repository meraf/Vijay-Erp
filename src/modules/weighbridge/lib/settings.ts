import { z } from 'zod';

const weight = z.string().trim().regex(/^\d{1,9}(\.\d{1,3})?$/);
export const blockCloseSchema = z.object({
  plateDisagree: z.boolean(),
  plateChanged: z.boolean(),
  implausible: z.boolean(),
  netNotPositive: z.boolean(),
  missingImage: z.boolean(),
});
export type BlockCloseRules = z.infer<typeof blockCloseSchema>;

export const weighbridgeSettingsSchema = z.object({
  requireAllSlots: z.boolean(),
  requireMinimumSlots: z.boolean(),
  allocationToleranceKg: weight,
  allowManualWeight: z.boolean(),
  minWeightKg: weight,
  maxWeightKg: weight,
  /** Largest share of differing characters for two plates to count as the same (0..0.6). */
  plateThreshold: z.number().min(0).max(0.6),
  blockClose: blockCloseSchema,
  autoFullscreen: z.boolean(),
});
export type WeighbridgeSettings = z.infer<typeof weighbridgeSettingsSchema>;

export const DEFAULT_WEIGHBRIDGE_SETTINGS: WeighbridgeSettings = {
  requireAllSlots: false,
  requireMinimumSlots: true,
  allocationToleranceKg: '5',
  allowManualWeight: true,
  minWeightKg: '100',
  maxWeightKg: '150000',
  plateThreshold: 0.15,
  blockClose: { plateDisagree: true, plateChanged: true, implausible: true, netNotPositive: true, missingImage: false },
  autoFullscreen: false,
};

/** app_settings keys (scope 'global'). */
export const WEIGHBRIDGE_SETTING_KEYS = {
  requireAllSlots: 'weighbridge.require_all_slots',
  requireMinimumSlots: 'weighbridge.require_minimum_slots',
  allocationToleranceKg: 'weighbridge.allocation_tolerance_kg',
  allowManualWeight: 'weighbridge.allow_manual_weight',
  minWeightKg: 'weighbridge.min_weight_kg',
  maxWeightKg: 'weighbridge.max_weight_kg',
  plateThreshold: 'weighbridge.plate_threshold',
  blockClose: 'weighbridge.block_close',
  autoFullscreen: 'weighbridge.auto_fullscreen',
} as const satisfies Record<keyof WeighbridgeSettings, string>;

/** The limits must leave a usable range. */
export const limitsValid = (s: Pick<WeighbridgeSettings, 'minWeightKg' | 'maxWeightKg'>) => Number(s.minWeightKg) < Number(s.maxWeightKg);
