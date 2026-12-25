import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';

const def = (name: string, kind: SettingDef['kind'], schema: z.ZodType, value: unknown, order: number) =>
  defineSetting(`ocr.${name}`, 'ocr', kind, schema, value, order, { noDescription: true });
const share = z.number().min(0).max(1);
const kg = z.string().regex(/^\d+(\.\d+)?$/);

export const settings: SettingDef[] = [
  def('plate_confidence', 'number', share, 0.85, 10),
  def('weight_confidence', 'number', share, 0.9, 20),
  def('weight_min', 'text', kg, '100', 30),
  def('weight_max', 'text', kg, '100000', 40),
  def('plate_patterns', 'text', z.string().regex(/^(in_state|in_bh|et_generic|free)(,(in_state|in_bh|et_generic|free))*$/), 'et_generic,in_state,in_bh,free', 50),
  def('plates_agree_threshold', 'number', share, 0.2, 60),
  def('require_override_reason', 'boolean', z.boolean(), true, 70),
];
