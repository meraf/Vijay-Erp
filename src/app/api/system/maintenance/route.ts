import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { setMaintenance } from '@/modules/backup/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiRoute({ permission: 'system.maintenance', withTx: true, body: z.object({ on: z.boolean() }) }, (c) =>
  setMaintenance(c.tx, c.body.on, { actor: c.actor, now: c.now, ip: c.ip, mutationId: c.mutationId }));
