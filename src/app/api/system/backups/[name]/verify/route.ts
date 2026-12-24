import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { startVerify } from '@/modules/backup/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiRoute(
  { permission: 'system.backup', params: z.object({ name: z.string().max(80) }), rateLimit: { limit: 20, windowSeconds: 600, name: 'backup-verify' } },
  (c) => startVerify(c.tx, c.params.name, { actor: c.actor, now: c.now, ip: c.ip, mutationId: c.mutationId }),
);
