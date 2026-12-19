import { DEFAULT_LABEL_SIZE, type LabelSize } from './label';
import { DEFAULT_SHIFTS } from './shifts';
import type { CustomFieldDef, ShiftDef } from './types';

export interface BatchSettings {
  shifts: ShiftDef[];
  label: LabelSize;
  /** Admin-defined extra fields, per finished product item id. */
  customFields: Record<string, CustomFieldDef[]>;
  /** false: issues must follow the FIFO suggestion. */
  allowManualLots: boolean;
  requireConsumptionBeforeOutput: boolean;
}
/** app_settings keys (scope 'global'). */
export const BATCH_SETTING_KEYS = {
  shifts: 'batches.shifts',
  label: 'batches.label',
  customFields: 'batches.custom_fields',
  allowManualLots: 'batches.allow_manual_lots',
  requireConsumptionBeforeOutput: 'batches.require_consumption_before_output',
} as const;
export const DEFAULT_BATCH_SETTINGS: BatchSettings = {
  shifts: DEFAULT_SHIFTS, label: DEFAULT_LABEL_SIZE, customFields: {}, allowManualLots: true, requireConsumptionBeforeOutput: true,
};
