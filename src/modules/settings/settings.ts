import type { SettingDef } from '@/lib/registry-types';
import { AUTH_SETTING_KEYS, DEFAULT_AUTH_SETTINGS, authSettingSchemas } from '@/modules/auth/lib/settings';
import { defineSetting } from './lib/define';
import {
  DEFAULT_COPY_LABEL_FIRST, DEFAULT_COPY_LABEL_SECOND, DEFAULT_LOCALIZATION, DEFAULT_PRINT, LOCALIZATION_KEYS, PRINT_KEYS,
  localizationSchemas, printSchemas,
} from './lib/schemas';

const L = LOCALIZATION_KEYS;
const P = PRINT_KEYS;
const A = AUTH_SETTING_KEYS;

/** Localization, Print and Security settings. Module settings come from each module's own `settings.ts`. */
export const settings: SettingDef[] = [
  defineSetting(L.defaultLocale, 'localization', 'select', localizationSchemas.defaultLocale, DEFAULT_LOCALIZATION.defaultLocale, 10, { options: ['en', 'hi', 'am', 'om'] }),
  defineSetting(L.timeZone, 'localization', 'text', localizationSchemas.timeZone, DEFAULT_LOCALIZATION.timeZone, 20),
  defineSetting(L.currencyCode, 'localization', 'text', localizationSchemas.currencyCode, DEFAULT_LOCALIZATION.currencyCode, 30),
  defineSetting(L.currencySymbol, 'localization', 'text', localizationSchemas.currencySymbol, DEFAULT_LOCALIZATION.currencySymbol, 35),

  defineSetting(P.paper, 'print', 'select', printSchemas.paper, DEFAULT_PRINT.paper, 10, { options: ['A4', 'Letter'] }),
  defineSetting(P.marginMm, 'print', 'number', printSchemas.marginMm, DEFAULT_PRINT.marginMm, 20),
  defineSetting(P.defaultCopies, 'print', 'select', printSchemas.defaultCopies, DEFAULT_PRINT.defaultCopies, 30, { options: ['1', '2'] }),
  defineSetting(P.copyLabelFirst, 'print', 'translatable', printSchemas.copyLabel, DEFAULT_COPY_LABEL_FIRST, 40),
  defineSetting(P.copyLabelSecond, 'print', 'translatable', printSchemas.copyLabel, DEFAULT_COPY_LABEL_SECOND, 50),
  defineSetting(P.headerText, 'print', 'translatable', printSchemas.headerText, {}, 60),
  defineSetting(P.footerText, 'print', 'translatable', printSchemas.footerText, {}, 70),
  defineSetting(P.showLogo, 'print', 'boolean', printSchemas.showLogo, DEFAULT_PRINT.showLogo, 80),

  defineSetting(A.sessionIdleHours, 'security', 'number', authSettingSchemas.sessionIdleHours, DEFAULT_AUTH_SETTINGS.sessionIdleHours, 10),
  defineSetting(A.maxFailedAttempts, 'security', 'number', authSettingSchemas.maxFailedAttempts, DEFAULT_AUTH_SETTINGS.maxFailedAttempts, 20),
  defineSetting(A.lockoutMinutes, 'security', 'number', authSettingSchemas.lockoutMinutes, DEFAULT_AUTH_SETTINGS.lockoutMinutes, 30),
  defineSetting(A.passwordMinLength, 'security', 'number', authSettingSchemas.passwordMinLength, DEFAULT_AUTH_SETTINGS.passwordMinLength, 40),
  defineSetting(A.loginAttemptsPerMinute, 'security', 'number', authSettingSchemas.loginAttemptsPerMinute, DEFAULT_AUTH_SETTINGS.loginAttemptsPerMinute, 50),
];
