import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { DEFAULT_QUALITY_SETTINGS, SETTING_KEYS, type QualitySettings } from '../lib/types';

/** Quality settings from app_settings; a missing or invalid value falls back to its default (separation of duties on). */
export async function loadQualitySettings(tx: Executor): Promise<QualitySettings> {
  const row = await one<{ value: unknown }>(tx, sql`SELECT value FROM app_settings WHERE scope = 'global' AND scope_id = '' AND key = ${SETTING_KEYS.separationOfDuties}`);
  return { separationOfDuties: typeof row?.value === 'boolean' ? row.value : DEFAULT_QUALITY_SETTINGS.separationOfDuties };
}
