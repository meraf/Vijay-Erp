import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { DEFAULT_KEYS } from './lib/preference-schema';
import { NOTIFICATION_TYPES } from './lib/types';

const id = `(${NOTIFICATION_TYPES.map((t) => t.id).join('|')})`;
const clock = z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/);
const def = (key: string, kind: SettingDef['kind'], schema: z.ZodType, value: unknown, order: number) =>
  defineSetting(key, 'notifications', kind, schema, value, order);

/** Plant defaults for people who have not chosen their own. */
export const settings: SettingDef[] = [
  def(DEFAULT_KEYS.desktop, 'boolean', z.boolean(), false, 10),
  def(DEFAULT_KEYS.quietFrom, 'text', clock, '', 20),
  def(DEFAULT_KEYS.quietTo, 'text', clock, '', 30),
  def(DEFAULT_KEYS.muted, 'text', z.string().regex(new RegExp(`^$|^${id}(,${id})*$`)), '', 40),
];
