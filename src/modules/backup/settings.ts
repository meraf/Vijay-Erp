import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';

const count = (min: number) => z.coerce.number().int().min(min).max(1000);

/** Read by scripts/backup.mjs as well as the Backups page. Until saved, the server's configuration file applies. */
export const settings: SettingDef[] = [
  defineSetting('backup.keepDaily', 'backup', 'number', count(1), 7, 10),
  defineSetting('backup.keepWeekly', 'backup', 'number', count(0), 4, 20),
  defineSetting('backup.keepMonthly', 'backup', 'number', count(0), 12, 30),
  defineSetting('backup.offsiteEnabled', 'backup', 'boolean', z.boolean(), true, 40),
];
