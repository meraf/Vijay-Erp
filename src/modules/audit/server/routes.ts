import { apiRoute } from '@/lib/api/route';
import { db, type Tx } from '@/db/client';
import { auditCsvHeader, auditCsvLine, auditCsvName } from '../lib/audit-csv';
import { auditFilterSchema, auditListQuery } from '../lib/audit-query';
import { one, sql } from '@/modules/inventory/server/sql';
import { writeAudit, verifyAuditChain } from './index';
import { auditFacets, listAudit, streamAudit } from './query';

/** GET /api/audit?from=&to=&user=&entityType=&entityId=&action=&q=&cursor=&limit= (newest first; `nextCursor` null on the last page). */
export const auditListRoute = apiRoute({ permission: 'audit.view', query: auditListQuery }, async ({ query, tx }) => {
  const { cursor, limit, ...filter } = query;
  return listAudit(tx, filter, { cursor, limit });
});

/** GET /api/audit/facets: action names, entity types and people that appear in the recent log (for the filter lists). */
export const auditFacetsRoute = apiRoute({ permission: 'audit.view' }, async ({ tx, now }) => auditFacets(tx, now));

/**
 * POST /api/audit/verify: re-computes the whole hash chain. `brokenId` is the first altered row; `brokenSeq` is its position.
 * The check itself is written to the log (after the check, so the result describes the log as it was).
 */
export const auditVerifyRoute = apiRoute({ permission: 'audit.verify', withTx: true, idempotent: false, rateLimit: { limit: 6, windowSeconds: 300, per: 'user', name: 'audit.verify' } }, async (c) => {
  const result = await verifyAuditChain(c.tx);
  let brokenSeq: string | null = null;
  if (result.brokenId) {
    brokenSeq = (await one<{ seq: string }>(c.tx, sql`SELECT seq::text AS seq FROM audit_log WHERE id = ${result.brokenId}::uuid`))?.seq ?? null;
  }
  await writeAudit(c.tx, {
    action: 'audit.verify', entityType: 'audit', entityId: 'log', summary: { ok: result.ok, checked: result.checked, brokenSeq },
    actor: { userId: c.user.id, label: c.user.fullName }, at: c.now, ip: c.ip === 'unknown' ? null : c.ip,
  });
  return { ok: result.ok, checked: result.checked, brokenId: result.brokenId, brokenSeq, verifiedAt: c.now.toISOString() };
});

/** GET /api/audit/export?<same filters>: streams a UTF-8 CSV (with BOM for Excel), oldest first. */
export const auditExportRoute = apiRoute({ permission: 'audit.export', query: auditFilterSchema, withTx: true, rateLimit: { limit: 10, windowSeconds: 300, per: 'user', name: 'audit.export' } }, async (c) => {
  await writeAudit(c.tx, {
    action: 'audit.export', entityType: 'audit', entityId: 'log', summary: { filter: c.query },
    actor: { userId: c.user.id, label: c.user.fullName }, at: c.now, ip: c.ip === 'unknown' ? null : c.ip,
  });
  const filter = c.query;
  const encoder = new TextEncoder();
  const source = streamAudit(db as unknown as Tx, filter);
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode('\uFEFF' + auditCsvHeader()));
    },
    async pull(controller) {
      try {
        const next = await source.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(next.value.map(auditCsvLine).join('')));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await source.return(undefined);
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${auditCsvName(c.now)}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
