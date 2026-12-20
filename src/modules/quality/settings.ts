import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { DEFAULT_QUALITY_SETTINGS, SETTING_KEYS } from './lib/types';

/** Quality settings shown on the Settings screen. `loadQualitySettings` reads the same key and default. Texts live in messages/<locale>/quality.json. */
export const settings: SettingDef[] = [
  {
    ...defineSetting(SETTING_KEYS.separationOfDuties, 'quality', 'boolean', z.boolean(), DEFAULT_QUALITY_SETTINGS.separationOfDuties, 10),
    labelKey: 'quality.settings.separationOfDuties.label',
    descriptionKey: 'quality.settings.separationOfDuties.description',
  },
];
