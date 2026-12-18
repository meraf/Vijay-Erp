import { z } from 'zod';
import { DEFAULT_MIN_PASSWORD_LENGTH } from './password';

/** app_settings keys. Admins change them in Settings; nothing here is hard-wired. */
export const AUTH_SETTING_KEYS = {
  passwordMinLength: 'auth.password_min_length',
  maxFailedAttempts: 'auth.max_failed_attempts',
  lockoutMinutes: 'auth.lockout_minutes',
  sessionIdleHours: 'auth.session_idle_hours',
  loginAttemptsPerMinute: 'auth.login_attempts_per_minute',
} as const;

export const authSettingSchemas = {
  passwordMinLength: z.number().int().min(8).max(64),
  maxFailedAttempts: z.number().int().min(3).max(20),
  lockoutMinutes: z.number().int().min(1).max(1440),
  sessionIdleHours: z.number().int().min(1).max(168),
  loginAttemptsPerMinute: z.number().int().min(3).max(120),
};
export type AuthSettings = { [K in keyof typeof authSettingSchemas]: z.output<(typeof authSettingSchemas)[K]> };

export const DEFAULT_AUTH_SETTINGS: AuthSettings = {
  passwordMinLength: DEFAULT_MIN_PASSWORD_LENGTH,
  maxFailedAttempts: 5,
  lockoutMinutes: 15,
  sessionIdleHours: 12,
  loginAttemptsPerMinute: 10,
};

/** Applies stored values over the defaults; anything missing or invalid keeps its default. */
export function resolveAuthSettings(stored: Readonly<Record<string, unknown>>): AuthSettings {
  const result: AuthSettings = { ...DEFAULT_AUTH_SETTINGS };
  for (const name of Object.keys(AUTH_SETTING_KEYS) as (keyof AuthSettings)[]) {
    const parsed = authSettingSchemas[name].safeParse(stored[AUTH_SETTING_KEYS[name]]);
    if (parsed.success) result[name] = parsed.data;
  }
  return result;
}
