import { z } from 'zod';
import type { SettingDef, SettingKind } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { ATTENDANCE_DEFAULTS, type AttendanceSettingKey } from './lib/rules';

const minutes = (max: number) => z.number().int().min(0).max(max);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const def = (key: AttendanceSettingKey, kind: SettingKind, schema: z.ZodType, order: number): SettingDef => {
  const name = key.split('.')[1]!;
  return {
    ...defineSetting(key, 'attendance', kind, schema, ATTENDANCE_DEFAULTS[key], order),
    labelKey: `attendance.settings.${name}.label`,
    descriptionKey: `attendance.settings.${name}.description`,
  };
};

export const settings: SettingDef[] = [
  def('attendance.grace_minutes', 'number', minutes(180), 10),
  def('attendance.rounding_minutes', 'number', minutes(60), 20),
  def('attendance.duplicate_minutes', 'number', minutes(60), 30),
  def('attendance.min_session_minutes', 'number', minutes(240), 40),
  def('attendance.overtime_threshold_minutes', 'number', minutes(480), 50),
  def('attendance.night_start', 'text', clock, 60),
  def('attendance.night_end', 'text', clock, 70),
  def('attendance.weekly_off_days', 'text', z.string().regex(/^([0-6](,[0-6]){0,5})?$/), 80),
  def('attendance.deduct_break', 'boolean', z.boolean(), 90),
  def('attendance.auto_approve_device', 'boolean', z.boolean(), 100),
  def('attendance.separation_of_duties', 'boolean', z.boolean(), 105),
  def('attendance.gateway_host', 'text', z.string().trim().max(253).regex(/^[A-Za-z0-9.-]*$/), 110),
  def('attendance.adms_port', 'number', z.number().int().min(1).max(65535), 120),
  def('attendance.device_status_keys', 'boolean', z.boolean(), 130),
];
