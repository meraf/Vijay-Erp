import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';

const PURPOSES = ['plate', 'scale_display', 'overall', 'none'] as const;
const def = (name: string, kind: SettingDef['kind'], schema: z.ZodType, value: unknown, order: number, options?: readonly string[]) =>
  defineSetting(`cameras.${name}`, 'cameras', kind, schema, value, order, { noDescription: true, options });
const purpose = (slot: string, value: string, order: number) => def(`purpose_${slot}`, 'select', z.enum(PURPOSES), value, order, PURPOSES);

export const settings: SettingDef[] = [
  def('preview_width', 'number', z.number().int().min(320).max(1920), 640, 10),
  def('preview_fps', 'number', z.number().int().min(1).max(30), 10, 20),
  def('capture_quality', 'number', z.number().int().min(50).max(100), 92, 30),
  purpose('front', 'plate', 40),
  purpose('rear', 'plate', 50),
  purpose('middle', 'scale_display', 60),
  purpose('fourth', 'overall', 70),
  def('gateway_url', 'text', z.string().trim().max(500).regex(/^(https?:\/\/\S+)?$/), '', 80),
];
