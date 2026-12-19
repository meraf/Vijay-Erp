import { z } from 'zod';

/** Filters shared by the list, the CSV export and the audit screen. Empty text means "no filter". */
const blank = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

/** A UTC instant ('2026-12-01T00:00:00.000Z') or a calendar day ('2026-12-01', read as a UTC day). */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const when = z.preprocess(blank, z.string().trim().max(40).refine((v) => DAY.test(v) ? !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) : INSTANT.test(v) && !Number.isNaN(Date.parse(v)), 'audit.validation.date_invalid').optional());

export const AUDIT_PAGE_DEFAULT = 50;
export const AUDIT_PAGE_MAX = 100;

export const auditFilterSchema = z.object({
  from: when,
  to: when,
  user: z.preprocess(blank, z.uuid().optional()),
  entityType: text(80),
  entityId: text(120),
  action: text(120),
  q: text(120),
});
export type AuditFilter = z.infer<typeof auditFilterSchema>;

export const auditListQuery = auditFilterSchema.extend({
  cursor: z.preprocess(blank, z.string().regex(/^\d{1,18}$/, 'audit.validation.cursor_invalid').optional()),
  limit: z.preprocess(blank, z.coerce.number().int().min(1).max(AUDIT_PAGE_MAX).default(AUDIT_PAGE_DEFAULT)),
});
export type AuditListQuery = z.infer<typeof auditListQuery>;

/** Inclusive start and exclusive end as ISO instants. A bare day covers the whole UTC day. */
export function rangeBounds(from?: string, to?: string): { from: string | null; to: string | null } {
  const start = from ? (DAY.test(from) ? `${from}T00:00:00.000Z` : new Date(from).toISOString()) : null;
  let end: string | null = null;
  if (to) {
    if (DAY.test(to)) end = new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000).toISOString();
    else end = new Date(to).toISOString();
  }
  return { from: start, to: end };
}

/** Makes user text safe inside LIKE: `%`, `_` and the escape character lose their special meaning. */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

export const nextCursor = (rows: readonly { seq: string }[], limit: number): string | null => (rows.length >= limit && rows.length > 0 ? rows[rows.length - 1]!.seq : null);

// --- redaction -------------------------------------------------------------------------------------------------------

const SECRET_KEY = /(pass(word|wd)?|secret|token|api_?key|private_?key|credential)/i;
export const REDACTED = '[hidden]';

/** Replaces the value of any secret-looking key, at any depth. Audit rows should never hold them; this is the safety net. */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) ? REDACTED : redactSecrets(v, depth + 1)]));
}
