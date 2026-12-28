import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { namesSchema } from '@/modules/settings/lib/schemas';
import { DEFAULT_QUALITY_SETTINGS, SETTING_KEYS, VERIFY_URL } from './lib/types';

/** Quality settings shown on the Settings screen. `loadQualitySettings` reads the same keys and defaults. Texts live in messages/<locale>/quality.json. */
export const settings: SettingDef[] = [
  {
    ...defineSetting(SETTING_KEYS.separationOfDuties, 'quality', 'boolean', z.boolean(), DEFAULT_QUALITY_SETTINGS.separationOfDuties, 10),
    labelKey: 'quality.settings.separationOfDuties.label',
    descriptionKey: 'quality.settings.separationOfDuties.description',
  },
  {
    ...defineSetting(SETTING_KEYS.certificateFooter, 'quality', 'translatable', namesSchema, DEFAULT_QUALITY_SETTINGS.certificateFooter, 20),
    labelKey: 'quality.settings.certificateFooter.label',
    descriptionKey: 'quality.settings.certificateFooter.description',
  },
  {
    ...defineSetting(SETTING_KEYS.defaultStandardText, 'quality', 'text', z.string().trim().max(500), DEFAULT_QUALITY_SETTINGS.defaultStandardText, 30),
    labelKey: 'quality.settings.defaultStandardText.label',
    descriptionKey: 'quality.settings.defaultStandardText.description',
  },
  {
    ...defineSetting(SETTING_KEYS.verifyBaseUrl, 'quality', 'text', z.string().trim().max(200).regex(VERIFY_URL), DEFAULT_QUALITY_SETTINGS.verifyBaseUrl, 40),
    labelKey: 'quality.settings.verifyBaseUrl.label',
    descriptionKey: 'quality.settings.verifyBaseUrl.description',
  },
];
