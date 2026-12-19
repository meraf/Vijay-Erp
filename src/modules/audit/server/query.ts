import { escapeLike, nextCursor, rangeBounds, redactSecrets, type AuditFilter } from '../lib/audit-query';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { SQL } from 'drizzle-orm';

export interface AuditRow {
  seq: string;
  id: string;
  at: string;
  actorUserId: string | null;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: unknown;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  rowHash: string;
}

export interface AuditPage { rows: AuditRow[]; nextCursor: string | null }
export interface AuditFacets { actions: string[]; entityTypes: string[]; actors: { id: string; label: string }[] }

const COLUMNS = sql`seq::text AS seq, id::text AS id,
  to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
  actor_user_id::text AS "actorUserId", actor_label AS "actorLabel", action, entity_type AS "entityType", entity_id AS "entityId",
  summary, before, after, reason, ip, row_hash AS "rowHash"`;

/** Builds the WHERE clause from the filters. Everything user-supplied is a bound parameter. */
export function auditWhere(filter: AuditFilter, bounds: { before?: string | null; after?: string | null } = {}): SQL {
  const parts: SQL[] = [];
  const range = rangeBounds(filter.from, filter.to);
  if (range.from) parts.push(sql`at >= ${range.from}::timestamptz`);
  if (range.to) parts.push(sql`at < ${range.to}::timestamptz`);
  if (filter.user) parts.push(sql`actor_user_id = ${filter.user}::uuid`);
  if (filter.entityType) parts.push(sql`entity_type = ${filter.entityType}`);
  if (filter.entityId) parts.push(sql`entity_id = ${filter.entityId}`);
  if (filter.action) parts.push(sql`action = ${filter.action}`);
  if (filter.q) {
    const like = `%${escapeLike(filter.q)}%`;
    parts.push(sql`(actor_label ILIKE ${like} OR action ILIKE ${like} OR entity_type ILIKE ${like} OR entity_id ILIKE ${like} OR reason ILIKE ${like} OR summary::text ILIKE ${like})`);
  }
  if (bounds.before) parts.push(sql`seq < ${bounds.before}::bigint`);
  if (bounds.after) parts.push(sql`seq > ${bounds.after}::bigint`);
  return parts.length ? sql`WHERE ${sql.join(parts, sql` AND `)}` : sql``;
}

const clean = (row: AuditRow): AuditRow => ({ ...row, summary: redactSecrets(row.summary), before: redactSecrets(row.before), after: redactSecrets(row.after) });

/** Newest first, keyset-paged by `seq` so deep pages stay fast on a long log. */
export async function listAudit(executor: Executor, filter: AuditFilter, options: { cursor?: string | null; limit: number }): Promise<AuditPage> {
  const list = await rows<AuditRow>(executor, sql`SELECT ${COLUMNS} FROM audit_log ${auditWhere(filter, { before: options.cursor })} ORDER BY audit_log.seq DESC LIMIT ${options.limit}`);
  return { rows: list.map(clean), nextCursor: nextCursor(list, options.limit) };
}

/** Every matching row, oldest first, in pages of `pageSize`; memory stays flat however long the log is. */
export async function* streamAudit(executor: Executor, filter: AuditFilter, pageSize = 500): AsyncGenerator<AuditRow[]> {
  let last: string | null = null;
  for (;;) {
    const where = auditWhere(filter, { after: last });
    const page = await rows<AuditRow>(executor, sql`SELECT ${COLUMNS} FROM audit_log ${where} ORDER BY audit_log.seq ASC LIMIT ${pageSize}`);
    if (page.length === 0) return;
    yield page.map(clean);
    last = page[page.length - 1]!.seq;
    if (page.length < pageSize) return;
  }
}

/** Values for the filter lists, from the last 180 days (keeps the scan on the `at` index). */
export async function auditFacets(executor: Executor, now: Date): Promise<AuditFacets> {
  const since = new Date(now.getTime() - 180 * 86_400_000).toISOString();
  const [actions, entityTypes, actors] = await Promise.all([
    rows<{ v: string }>(executor, sql`SELECT DISTINCT action AS v FROM audit_log WHERE at >= ${since}::timestamptz ORDER BY 1 LIMIT 300`),
    rows<{ v: string }>(executor, sql`SELECT DISTINCT entity_type AS v FROM audit_log WHERE at >= ${since}::timestamptz ORDER BY 1 LIMIT 200`),
    rows<{ id: string; label: string }>(executor, sql`
      SELECT DISTINCT ON (actor_user_id) actor_user_id::text AS id, actor_label AS label FROM audit_log
      WHERE actor_user_id IS NOT NULL AND at >= ${since}::timestamptz ORDER BY actor_user_id, at DESC LIMIT 500`),
  ]);
  return { actions: actions.map((r) => r.v), entityTypes: entityTypes.map((r) => r.v), actors: actors.sort((a, b) => a.label.localeCompare(b.label)) };
}
