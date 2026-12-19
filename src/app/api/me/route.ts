import { meGetRoute, meUpdateRoute } from '@/modules/auth/server/admin-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = meGetRoute;
export const PATCH = meUpdateRoute;
