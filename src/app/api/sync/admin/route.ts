import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { resolveConflict } from '@/modules/sync/server/conflicts';
import { readAdmin, serverRole } from '@/modules/sync/server/status';
import { requestSync, setPaused } from '@/modules/sync/worker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pause'), paused: z.boolean() }),
  z.object({ action: z.literal('now') }),
  z.object({ action: z.literal('resolve'), id: z.string().uuid(), choice: z.enum(['keep_head_office', 'send_to_head_office', 'use_plant']) }),
]);

export const GET = apiRoute({ permission: 'sync.view' }, (c) => readAdmin(c.tx));
export const POST = apiRoute({ permission: 'sync.manage', withTx: true, body }, async (c) => {
  const run = (fn: (tx: typeof c.tx) => unknown) => fn(c.tx);
  if (c.body.action === 'pause') await setPaused(run as never, c.body.paused);
  else if (c.body.action === 'now') await requestSync(run as never);
  else await resolveConflict(c.tx, { id: c.body.id, action: c.body.choice }, { role: serverRole(), actor: c.actor, now: c.now });
  return { done: true };
});
