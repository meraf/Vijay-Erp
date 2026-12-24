import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { readOverview } from '@/modules/sync/server/status';
import { setPaused } from '@/modules/sync/worker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'sync.view' }, (c) => readOverview(c.tx));
export const POST = apiRoute({ permission: 'sync.manage', withTx: true, body: z.object({ paused: z.boolean() }) }, async (c) => {
  await setPaused((fn) => fn(c.tx as never), c.body.paused);
  return { paused: c.body.paused };
});
