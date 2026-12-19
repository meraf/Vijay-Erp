import { z } from 'zod';
import { newId } from '@/lib/ids';
import { apiRoute } from '@/lib/api/route';
import { AppError } from '@/lib/api/errors';
import { one, rows, sql } from '@/modules/inventory/server/sql';
import { cleanPreset, presetBodySchema } from '@/modules/reports/lib/query';
import { reportFields, requireReport } from '@/modules/reports/server/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const params = z.object({ reportId: z.string().max(100) });
interface PresetRow extends Record<string, unknown> { id: string; name: string; filters: Record<string, unknown> }
const out = (r: PresetRow) => ({ id: r.id, name: r.name, filters: r.filters });

/** Saved filter presets of the signed-in user for one report. Private to the user; needs the report's permission. */
export const GET = apiRoute({ params }, async (c) => {
  requireReport(c.params.reportId, c.actor.can);
  const list = await rows<PresetRow>(c.tx, sql`SELECT id, name, filters FROM report_presets WHERE user_id = ${c.user.id}::uuid AND report_id = ${c.params.reportId} ORDER BY lower(name)`);
  return list.map(out);
});

/** Saving under an existing name replaces that preset. */
export const POST = apiRoute({ params, body: presetBodySchema, successStatus: 201 }, async (c) => {
  const report = requireReport(c.params.reportId, c.actor.can);
  const filters = cleanPreset(reportFields(report), c.body.filters);
  const row = await one<PresetRow>(c.tx, sql`
    INSERT INTO report_presets (id, user_id, report_id, name, filters, created_at)
    VALUES (${newId()}::uuid, ${c.user.id}::uuid, ${report.id}, ${c.body.name}, ${JSON.stringify(filters)}::jsonb, ${c.now.toISOString()}::timestamptz)
    ON CONFLICT (user_id, report_id, name) DO UPDATE SET filters = EXCLUDED.filters
    RETURNING id, name, filters`);
  return out(row!);
});

export const DELETE = apiRoute({ params, query: z.object({ id: z.uuid() }) }, async (c) => {
  requireReport(c.params.reportId, c.actor.can);
  const gone = await one<{ id: string }>(c.tx, sql`DELETE FROM report_presets WHERE id = ${c.query.id}::uuid AND user_id = ${c.user.id}::uuid AND report_id = ${c.params.reportId} RETURNING id`);
  if (!gone) throw new AppError('not_found', { entity: 'preset' }, 404);
  return { id: gone.id };
});
