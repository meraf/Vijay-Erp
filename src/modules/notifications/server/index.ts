import type { SQL } from 'drizzle-orm';
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';

export type Severity = 'info' | 'success' | 'warning' | 'critical';

interface NotificationBase {
  severity: Severity;
  titleKey: string;
  bodyKey: string;
  params: Record<string, unknown>;
  link: string;
  /** A second notification with the same key is silently skipped. */
  dedupeKey: string;
  at: Date;
}
export interface RoleNotification extends NotificationBase { roleKey: string }
export interface UserNotification extends Omit<NotificationBase, 'dedupeKey'> { userId: string; dedupeKey?: string | null }

/** Adds a notification for one user. Returns false when the dedupeKey was already used. */
export async function createNotification(tx: Executor, n: UserNotification): Promise<boolean> {
  const row = await one<{ id: string }>(tx, sql`
    INSERT INTO notifications (id, user_id, severity, title_key, body_key, params, link, dedupe_key, created_at)
    VALUES (${newId()}::uuid, ${n.userId}::uuid, ${n.severity}::text, ${n.titleKey}::text, ${n.bodyKey}::text, ${jsonb(n.params)}, ${n.link}::text, ${n.dedupeKey ?? null}::text, ${n.at.toISOString()}::timestamptz)
    ON CONFLICT (dedupe_key) DO NOTHING RETURNING id::text AS id`);
  return row !== undefined;
}

/** Adds a notification for everybody holding a role. Skips roles that do not exist and repeats of the same dedupeKey. */
export async function notifyRole(tx: Executor, n: RoleNotification): Promise<void> {
  await tx.execute(sql`
    INSERT INTO notifications (id, role_key, severity, title_key, body_key, params, link, dedupe_key, created_at)
    SELECT ${newId()}::uuid, r.key, ${n.severity}::text, ${n.titleKey}::text, ${n.bodyKey}::text, ${jsonb(n.params)}, ${n.link}::text, ${n.dedupeKey}::text, ${n.at.toISOString()}::timestamptz
    FROM roles r WHERE r.key = ${n.roleKey}
    ON CONFLICT (dedupe_key) DO NOTHING`);
}

/** Who is asking: a user sees notifications addressed to them and to any of their roles, except types they muted. */
export interface Recipient { id: string; roles: readonly string[]; muted?: readonly string[] }
export interface NotificationRow {
  id: string; severity: Severity; titleKey: string; bodyKey: string; params: Record<string, unknown>;
  link: string | null; createdAt: string; read: boolean;
}

export const visible = (who: Recipient) => sql`(n.user_id = ${who.id}::uuid OR n.role_key IN (SELECT jsonb_array_elements_text(${jsonb(who.roles)})))
  AND n.title_key NOT IN (SELECT jsonb_array_elements_text(${jsonb(who.muted ?? [])}))`;

export async function listNotifications(tx: Executor, who: Recipient, options: { limit?: number; offset?: number; unreadOnly?: boolean } = {}): Promise<NotificationRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);
  return rows<NotificationRow>(tx, sql`
    SELECT n.id::text AS id, n.severity, n.title_key AS "titleKey", n.body_key AS "bodyKey", n.params, n.link,
      to_char(n.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
      (n.read_at IS NOT NULL OR r.notification_id IS NOT NULL) AS read
    FROM notifications n LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ${who.id}::uuid
    WHERE ${visible(who)} ${options.unreadOnly ? sql`AND n.read_at IS NULL AND r.notification_id IS NULL` : sql``}
    ORDER BY n.created_at DESC, n.id DESC LIMIT ${limit} OFFSET ${offset}`);
}

export async function countUnread(tx: Executor, who: Recipient): Promise<number> {
  const row = await one<{ n: string }>(tx, sql`
    SELECT count(*)::text AS n FROM notifications n LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ${who.id}::uuid
    WHERE ${visible(who)} AND n.read_at IS NULL AND r.notification_id IS NULL`);
  return Number(row?.n ?? 0);
}

async function markWhere(tx: Executor, who: Recipient, filter: SQL, at: Date): Promise<void> {
  const stamp = at.toISOString();
  await tx.execute(sql`UPDATE notifications n SET read_at = ${stamp}::timestamptz WHERE n.user_id = ${who.id}::uuid AND n.read_at IS NULL AND ${filter}`);
  await tx.execute(sql`
    INSERT INTO notification_reads (notification_id, user_id, read_at)
    SELECT n.id, ${who.id}::uuid, ${stamp}::timestamptz FROM notifications n
    WHERE n.role_key IN (SELECT jsonb_array_elements_text(${jsonb(who.roles)})) AND ${filter}
    ON CONFLICT DO NOTHING`);
}

/** Marks the given notifications read for this user only; ids that are not theirs are ignored. */
export async function markRead(tx: Executor, who: Recipient, ids: readonly string[], at: Date = new Date()): Promise<void> {
  if (ids.length === 0) return;
  await markWhere(tx, who, sql`n.id IN (SELECT jsonb_array_elements_text(${jsonb(ids)})::uuid)`, at);
}

export async function markAllRead(tx: Executor, who: Recipient, at: Date = new Date()): Promise<void> {
  await markWhere(tx, who, sql`true`, at);
}
