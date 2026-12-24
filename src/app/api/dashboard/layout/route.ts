import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, rows, sql } from '@/modules/inventory/server/sql';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const ids = z.array(z.string().max(80)).max(100);
const body = z.object({ order: ids, hidden: ids });

export const PUT = apiRoute({ permission: 'dashboard.view', withTx: true, body }, async (c) => {
  await rows(c.tx, sql`INSERT INTO dashboard_layouts (user_id, widget_order, hidden)
    VALUES (${c.user.id}, ${jsonb(c.body.order)}, ${jsonb(c.body.hidden)})
    ON CONFLICT (user_id) DO UPDATE SET widget_order = EXCLUDED.widget_order, hidden = EXCLUDED.hidden, updated_at = now()`);
  await writeAudit(c.tx, { action: 'dashboard.layout.save', entityType: 'dashboard_layout', entityId: c.user.id, after: c.body, actor: c.actor, at: c.now, clientMutationId: c.mutationId });
  return { saved: true };
});
export const DELETE = apiRoute({ permission: 'dashboard.view', withTx: true }, async (c) => {
  await rows(c.tx, sql`DELETE FROM dashboard_layouts WHERE user_id = ${c.user.id}`);
  await writeAudit(c.tx, { action: 'dashboard.layout.reset', entityType: 'dashboard_layout', entityId: c.user.id, actor: c.actor, at: c.now, clientMutationId: c.mutationId });
  return { saved: true };
});
