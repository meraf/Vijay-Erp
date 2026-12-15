import { DEFAULT_LABEL_SIZE, validateLabelSize, type LabelSize } from '../lib/label';
import { validateFieldDefs } from '../lib/custom-fields';
import { batchSettingsSchema, type BatchSettingsValues } from '../lib/schema';
import { DEFAULT_SHIFTS, validateShifts } from '../lib/shifts';
import { BatchError, type Actor, type CustomFieldDef, type ShiftDef } from '../lib/types';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { iso } from './util';

export interface BatchSettings {
  shifts: ShiftDef[];
  label: LabelSize;
  /** Admin-defined extra fields, per finished product item id. */
  customFields: Record<string, CustomFieldDef[]>;
  /** false: issues must follow the FIFO suggestion. */
  allowManualLots: boolean;
  requireConsumptionBeforeOutput: boolean;
}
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

/** Global batch settings from app_settings; a missing or invalid value falls back to its default. */
export async function loadBatchSettings(tx: Executor): Promise<BatchSettings> {
  const found = await rows<{ key: string; value: unknown }>(tx, sql`
    SELECT key, value FROM app_settings WHERE scope = 'global' AND key IN (SELECT jsonb_array_elements_text(${jsonb(Object.values(BATCH_SETTING_KEYS))}))`);
  const shape = batchSettingsSchema.shape;
  const result: BatchSettings = { ...DEFAULT_BATCH_SETTINGS };
  for (const name of Object.keys(BATCH_SETTING_KEYS) as (keyof typeof BATCH_SETTING_KEYS)[]) {
    const raw = found.find((r) => r.key === BATCH_SETTING_KEYS[name])?.value;
    const parsed = shape[name].safeParse(raw);
    if (!parsed.success) continue;
    if (name === 'shifts' && validateShifts(parsed.data as ShiftDef[])) continue;
    if (name === 'label' && !validateLabelSize(parsed.data as LabelSize)) continue;
    (result as unknown as Record<string, unknown>)[name] = parsed.data;
  }
  return result;
}

/** Validates and stores all batch settings together (the screen saves them as one form) and audits the change. */
export async function saveBatchSettings(tx: Executor, values: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<BatchSettings> {
  const parsed = batchSettingsSchema.safeParse(values);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const next: BatchSettingsValues = parsed.data;
  const shiftIssue = validateShifts(next.shifts);
  if (shiftIssue) throw new BatchError(shiftIssue);
  if (!validateLabelSize(next.label)) throw new BatchError('label_size_invalid');
  for (const defs of Object.values(next.customFields)) {
    const issue = validateFieldDefs(defs);
    if (issue) throw new BatchError(issue);
  }
  const now = ctx.now ?? new Date();
  const before = await loadBatchSettings(tx);
  for (const name of Object.keys(BATCH_SETTING_KEYS) as (keyof typeof BATCH_SETTING_KEYS)[]) {
    await tx.execute(sql`
      INSERT INTO app_settings (key, scope, scope_id, value, version, updated_by, updated_at)
      VALUES (${BATCH_SETTING_KEYS[name]}, 'global', '', ${jsonb(next[name])}, 1, ${ctx.actor.userId}::uuid, ${iso(now)}::timestamptz)
      ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value, version = app_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
  }
  await ports.writeAudit(tx, { action: 'batches.settings.update', entityType: 'app_settings', entityId: 'batches', before, after: next, actor: ctx.actor, at: now });
  return next as BatchSettings;
}
