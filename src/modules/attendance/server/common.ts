import type { z } from 'zod';
import { serverEnv } from '@/config/env';
import { writeAudit } from '@/modules/audit/server';
import { sql, type Executor } from '@/modules/inventory/server/sql';
import { getSetting } from '@/modules/settings/server';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { ATTENDANCE_DEFAULTS, type AttendanceSettingKey } from '../lib/rules';

/** `code` is translated by the UI from `attendance.errors.<code>`. */
export class AttendanceError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
  }
}
export interface Actor { userId: string | null; label: string; can?(permission: string): boolean }
export interface Ctx { actor: Actor; now?: Date }

export const nowOf = (ctx: { now?: Date }) => ctx.now ?? new Date();
export function need(actor: Actor, permission: string) {
  if (actor.can && !actor.can(permission)) throw new AttendanceError('forbidden', { permission }, 403);
}
export function userId(actor: Actor): string {
  if (!actor.userId) throw new AttendanceError('user_required', {}, 403);
  return actor.userId;
}
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new AttendanceError('invalid_input', { field: result.error.issues[0]?.path.join('.') ?? '' });
  return result.data;
}
export const toDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));
export const uuidList = (ids: readonly string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
export const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

export async function setting<K extends AttendanceSettingKey>(tx: Executor, key: K): Promise<(typeof ATTENDANCE_DEFAULTS)[K]> {
  return (await getSetting<(typeof ATTENDANCE_DEFAULTS)[K]>(tx, key)) ?? ATTENDANCE_DEFAULTS[key];
}
export async function plantZone(tx: Executor): Promise<string> {
  return (await getSetting<string>(tx, LOCALIZATION_KEYS.timeZone)) || serverEnv().DEFAULT_TIMEZONE;
}
export async function audit(tx: Executor, ctx: Ctx, action: string, entityType: string, entityId: string, extra: { before?: unknown; after?: unknown; reason?: string | null } = {}) {
  await writeAudit(tx, { action, entityType, entityId, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: nowOf(ctx), ...extra });
}
