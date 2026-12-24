import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { readRecords } from '@/modules/sync/server/status';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const query = z.object({ ids: z.string().transform((s) => s.split(',')).pipe(z.array(z.string().uuid()).min(1).max(100)) });
export const GET = apiRoute({ query }, (c) => readRecords(c.tx, c.query.ids));
