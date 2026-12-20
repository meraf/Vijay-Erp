import { createRoute, listRoute } from '@/modules/batches/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = listRoute;
export const POST = createRoute;
