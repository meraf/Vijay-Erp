import { apiRoute } from '@/lib/api/route';
import { overview, startBackup } from '@/modules/backup/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiRoute({ permission: 'system.backup' }, (c) => overview(c.tx));
export const POST = apiRoute({ permission: 'system.backup', rateLimit: { limit: 10, windowSeconds: 600 } }, (c) =>
  startBackup(c.tx, { actor: c.actor, now: c.now, ip: c.ip, mutationId: c.mutationId }));
