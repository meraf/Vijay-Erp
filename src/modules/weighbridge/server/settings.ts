import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { DEFAULT_WEIGHBRIDGE_SETTINGS, WEIGHBRIDGE_SETTING_KEYS, limitsValid, weighbridgeSettingsSchema, type WeighbridgeSettings } from '../lib/settings';
import { PERMISSION, WeighbridgeError } from '../lib/constants';
import { iso, need, type Actor } from './common';

/** Global weighbridge settings from app_settings; a missing or invalid value falls back to its default. */
export async function loadWeighbridgeSettings(tx: Executor): Promise<WeighbridgeSettings> {
  const found = await rows<{ key: string; value: unknown }>(tx, sql`
    SELECT key, value FROM app_settings WHERE scope = 'global' AND key IN (SELECT jsonb_array_elements_text(${jsonb(Object.values(WEIGHBRIDGE_SETTING_KEYS))}))`);
  const shape = weighbridgeSettingsSchema.shape;
  const result: WeighbridgeSettings = { ...DEFAULT_WEIGHBRIDGE_SETTINGS };
  for (const name of Object.keys(WEIGHBRIDGE_SETTING_KEYS) as (keyof WeighbridgeSettings)[]) {
    const raw = found.find((r) => r.key === WEIGHBRIDGE_SETTING_KEYS[name])?.value;
    const parsed = shape[name].safeParse(raw);
    if (parsed.success) (result as unknown as Record<string, unknown>)[name] = parsed.data;
  }
  return limitsValid(result) ? result : { ...result, minWeightKg: DEFAULT_WEIGHBRIDGE_SETTINGS.minWeightKg, maxWeightKg: DEFAULT_WEIGHBRIDGE_SETTINGS.maxWeightKg };
}

/** Validates and stores all weighbridge settings together (the screen saves them as one form) and audits the change. */
export async function saveWeighbridgeSettings(tx: Executor, values: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<WeighbridgeSettings> {
  need(ctx.actor, PERMISSION.settings);
  const parsed = weighbridgeSettingsSchema.safeParse(values);
  if (!parsed.success) throw new WeighbridgeError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  if (!limitsValid(parsed.data)) throw new WeighbridgeError('weight_limits_invalid');
  const now = ctx.now ?? new Date();
  const before = await loadWeighbridgeSettings(tx);
  for (const name of Object.keys(WEIGHBRIDGE_SETTING_KEYS) as (keyof WeighbridgeSettings)[]) {
    await tx.execute(sql`
      INSERT INTO app_settings (key, scope, scope_id, value, version, updated_by, updated_at)
      VALUES (${WEIGHBRIDGE_SETTING_KEYS[name]}, 'global', '', ${jsonb(parsed.data[name])}, 1, ${ctx.actor.userId}::uuid, ${iso(now)}::timestamptz)
      ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value, version = app_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
  }
  await ports.writeAudit(tx, { action: 'weighbridge.settings.update', entityType: 'app_settings', entityId: 'weighbridge', before, after: parsed.data, actor: ctx.actor, at: now });
  return parsed.data;
}
