import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';

export const settings: SettingDef[] = [
  defineSetting('system.logRetentionDays', 'system', 'number', z.coerce.number().int().min(1).max(365), 30, 10),
];
