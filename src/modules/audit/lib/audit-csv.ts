export const AUDIT_CSV_COLUMNS = ['seq', 'at', 'actor', 'action', 'entityType', 'entityId', 'reason', 'ip', 'summary', 'before', 'after', 'rowHash'] as const;

export interface AuditCsvRow {
  seq: string; at: string; actorLabel: string; action: string; entityType: string; entityId: string | null;
  reason: string | null; ip: string | null; summary: unknown; before: unknown; after: unknown; rowHash: string;
}

const FORMULA = /^[=+\-@\t\r]/;

/** One CSV cell: quoted when needed, and a leading formula character is neutralised so Excel never runs user text. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'string' ? value : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (FORMULA.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const auditCsvHeader = () => AUDIT_CSV_COLUMNS.join(',') + '\r\n';

export const auditCsvLine = (r: AuditCsvRow) =>
  [r.seq, r.at, r.actorLabel, r.action, r.entityType, r.entityId, r.reason, r.ip, r.summary, r.before, r.after, r.rowHash].map(csvCell).join(',') + '\r\n';

export const auditCsvName = (now: Date) => `audit-trail-${now.toISOString().slice(0, 10)}.csv`;
