import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { namesSchema } from '@/modules/settings/lib/schemas';
import { DEFAULT_QUALITY_SETTINGS, SETTING_KEYS, VERIFY_URL, type QualitySettings } from '../lib/types';

/** Quality settings from app_settings; a missing or invalid value falls back to its default (separation of duties on). */
export async function loadQualitySettings(tx: Executor): Promise<QualitySettings> {
  const found = await rows<{ key: string; value: unknown }>(tx, sql`SELECT key, value FROM app_settings WHERE scope = 'global' AND scope_id = ''
    AND key IN (${SETTING_KEYS.separationOfDuties}, ${SETTING_KEYS.certificateFooter}, ${SETTING_KEYS.defaultStandardText}, ${SETTING_KEYS.verifyBaseUrl})`);
  const value = (key: string) => found.find((r) => r.key === key)?.value;
  const separation = value(SETTING_KEYS.separationOfDuties);
  const footer = namesSchema.safeParse(value(SETTING_KEYS.certificateFooter));
  const standard = value(SETTING_KEYS.defaultStandardText);
  const verifyUrl = value(SETTING_KEYS.verifyBaseUrl);
  return {
    separationOfDuties: typeof separation === 'boolean' ? separation : DEFAULT_QUALITY_SETTINGS.separationOfDuties,
    certificateFooter: footer.success ? footer.data : DEFAULT_QUALITY_SETTINGS.certificateFooter,
    defaultStandardText: typeof standard === 'string' ? standard : DEFAULT_QUALITY_SETTINGS.defaultStandardText,
    verifyBaseUrl: typeof verifyUrl === 'string' && VERIFY_URL.test(verifyUrl) ? verifyUrl : DEFAULT_QUALITY_SETTINGS.verifyBaseUrl,
  };
}
