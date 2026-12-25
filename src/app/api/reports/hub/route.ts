import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { writeAudit } from '@/modules/audit/server';
import { rows, sql } from '@/modules/inventory/server/sql';
import { toRecentExport } from '@/modules/reports/lib/hub';
import { reportContext } from '@/modules/reports/server/context';
import { findReport, requireReport } from '@/modules/reports/server/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const body = z.object({ reportId: z.string().min(1).max(100), favourite: z.boolean() });

/** GET: the user's favourite reports and last exports, limited to reports they may still open. */
export const GET = apiRoute({ permission: 'reports.view', withTx: true }, async (c) => {
  const allowed = (id: string) => {
    const report = findReport(id);
    return !!report && c.actor.can(report.permission);
  };
  const favourites = await rows<{ report_id: string }>(c.tx, sql`SELECT report_id FROM report_favourites WHERE user_id = ${c.user.id}`);
  const exports = await rows<{ id: string; at: string; entity_id: string | null; summary: unknown }>(c.tx, sql`
    SELECT id, at, entity_id, summary FROM audit_log
    WHERE actor_user_id = ${c.user.id} AND action = 'report.export' ORDER BY at DESC LIMIT 30`);
  const { timeZone } = await reportContext(c.user, undefined, c.tx);
  return {
    timeZone,
    favourites: favourites.map((f) => f.report_id).filter(allowed),
    recent: exports.flatMap((row) => toRecentExport(row, allowed) ?? []).slice(0, 8),
  };
});

/** PUT: add or remove one favourite. The report's own permission is checked. */
export const PUT = apiRoute({ permission: 'reports.view', withTx: true, body }, async (c) => {
  const { reportId, favourite } = c.body;
  requireReport(reportId, c.actor.can);
  await rows(c.tx, favourite
    ? sql`INSERT INTO report_favourites (user_id, report_id) VALUES (${c.user.id}, ${reportId}) ON CONFLICT DO NOTHING`
    : sql`DELETE FROM report_favourites WHERE user_id = ${c.user.id} AND report_id = ${reportId}`);
  await writeAudit(c.tx, { action: favourite ? 'report.favourite.add' : 'report.favourite.remove', entityType: 'report', entityId: reportId, actor: c.actor, at: c.now, clientMutationId: c.mutationId });
  return { saved: true };
});
