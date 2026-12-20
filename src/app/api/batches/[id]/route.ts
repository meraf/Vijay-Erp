import { detailRoute, updateRoute } from '@/modules/batches/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = detailRoute;
export const PATCH = updateRoute;
