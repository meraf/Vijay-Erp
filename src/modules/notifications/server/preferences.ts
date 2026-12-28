import { serverEnv } from '@/config/env';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting, getSettingsBundle } from '@/modules/settings/server';
import { DEFAULT_KEYS, plantPreferences, type PreferencesInput } from '../lib/preference-schema';
import type { NotificationPreferences } from '../lib/preferences';

export interface PreferenceCtx { actor: { userId: string | null; label: string }; now: Date; mutationId?: string | null }
export interface LoadedPreferences { preferences: NotificationPreferences; custom: boolean }

interface Stored { mutedTypes: string[]; desktop: boolean; quietFrom: string | null; quietTo: string | null }

const stored = (tx: Executor, userId: string) => one<Stored>(tx, sql`
  SELECT muted_types AS "mutedTypes", desktop, quiet_from AS "quietFrom", quiet_to AS "quietTo"
  FROM notification_preferences WHERE user_id = ${userId}::uuid`);

export async function getPreferences(tx: Executor, userId: string): Promise<LoadedPreferences> {
  const row = await stored(tx, userId);
  if (!row) return { custom: false, preferences: plantPreferences(await getSettingsBundle(tx, Object.values(DEFAULT_KEYS))) };
  return {
    custom: true,
    preferences: {
      mutedTypes: row.mutedTypes, desktop: row.desktop,
      ...(row.quietFrom && row.quietTo ? { quietFrom: row.quietFrom, quietTo: row.quietTo } : {}),
    },
  };
}

export async function savePreferences(tx: Executor, userId: string, input: PreferencesInput, ctx: PreferenceCtx): Promise<void> {
  const before = await stored(tx, userId);
  const after = { mutedTypes: [...new Set(input.mutedTypes)], desktop: input.desktop, quietFrom: input.quietFrom || null, quietTo: input.quietTo || null };
  await tx.execute(sql`
    INSERT INTO notification_preferences (user_id, muted_types, desktop, quiet_from, quiet_to, updated_at)
    VALUES (${userId}::uuid, ${jsonb(after.mutedTypes)}, ${after.desktop}, ${after.quietFrom}::text, ${after.quietTo}::text, ${ctx.now.toISOString()}::timestamptz)
    ON CONFLICT (user_id) DO UPDATE SET muted_types = EXCLUDED.muted_types, desktop = EXCLUDED.desktop,
      quiet_from = EXCLUDED.quiet_from, quiet_to = EXCLUDED.quiet_to, updated_at = EXCLUDED.updated_at`);
  await writeAudit(tx, { action: 'notifications.preferences.save', entityType: 'notification_preferences', entityId: userId, before: before ?? null, after, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null });
}

export async function resetPreferences(tx: Executor, userId: string, ctx: PreferenceCtx): Promise<void> {
  const before = await stored(tx, userId);
  if (!before) return;
  await tx.execute(sql`DELETE FROM notification_preferences WHERE user_id = ${userId}::uuid`);
  await writeAudit(tx, { action: 'notifications.preferences.reset', entityType: 'notification_preferences', entityId: userId, before, actor: ctx.actor, at: ctx.now, clientMutationId: ctx.mutationId ?? null });
}

/** Title keys this person has been sent at some point (so they can switch off anything that reaches them). */
export async function receivedTitleKeys(tx: Executor, userId: string, roles: readonly string[]): Promise<string[]> {
  const found = await rows<{ key: string }>(tx, sql`
    SELECT DISTINCT title_key AS key FROM notifications
    WHERE user_id = ${userId}::uuid OR role_key IN (SELECT jsonb_array_elements_text(${jsonb(roles)}))`);
  return found.map((r) => r.key);
}

export const plantTimeZone = async (tx: Executor): Promise<string> =>
  (await getSetting<string>(tx, LOCALIZATION_KEYS.timeZone)) || serverEnv().DEFAULT_TIMEZONE;
