import { apiRoute } from '@/lib/api/route';
import { writeAudit } from '@/modules/audit/server';
import { one, rows, sql } from '@/modules/inventory/server/sql';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/help/tour -> `{ seen }` for the caller. */
export const GET = apiRoute({}, async (c) => ({
  seen: Boolean(await one(c.tx, sql`SELECT 1 AS seen FROM user_tours WHERE user_id = ${c.user.id}::uuid`)),
}));

/** POST /api/help/tour: the caller has finished or skipped the first-sign-in tour. Open to every role (own row only). */
export const POST = apiRoute({ withTx: true }, async (c) => {
  const added = await rows(c.tx, sql`INSERT INTO user_tours (user_id, seen_at) VALUES (${c.user.id}::uuid, ${c.now.toISOString()}::timestamptz)
    ON CONFLICT (user_id) DO NOTHING RETURNING user_id`);
  if (added.length) await writeAudit(c.tx, { action: 'help.tour.seen', entityType: 'user', entityId: c.user.id, actor: c.actor, at: c.now, clientMutationId: c.mutationId });
  return { seen: true };
});
