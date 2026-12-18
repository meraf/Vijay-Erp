import { rows, sql, jsonb, type Executor } from '@/modules/inventory/server/sql';
import { AUTH_SETTING_KEYS, resolveAuthSettings, type AuthSettings } from '../lib/settings';

/** Global auth settings from app_settings; a missing or invalid value falls back to its default. */
export async function loadAuthSettings(executor: Executor): Promise<AuthSettings> {
  const found = await rows<{ key: string; value: unknown }>(executor, sql`
    SELECT key, value FROM app_settings WHERE scope = 'global' AND key IN (SELECT jsonb_array_elements_text(${jsonb(Object.values(AUTH_SETTING_KEYS))}))`);
  return resolveAuthSettings(Object.fromEntries(found.map((r) => [r.key, r.value])));
}
