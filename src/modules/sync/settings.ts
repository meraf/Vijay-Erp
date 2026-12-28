import { z } from 'zod';
import type { SettingDef } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';

export const SYNC_DEFAULTS = { batch_size: 500, interval_seconds: 15, bandwidth_kbps: 0, max_attempts: 20 } as const;

const def = (name: keyof typeof SYNC_DEFAULTS, min: number, max: number, order: number): SettingDef =>
  defineSetting(`sync.${name}`, 'sync', 'number', z.number().int().min(min).max(max), SYNC_DEFAULTS[name], order);

export const settings: SettingDef[] = [
  def('batch_size', 10, 500, 10),
  def('interval_seconds', 5, 3600, 20),
  def('bandwidth_kbps', 0, 100_000, 30),
  def('max_attempts', 1, 100, 40),
];
