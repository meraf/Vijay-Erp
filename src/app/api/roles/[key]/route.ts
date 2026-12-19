import { roleGetRoute, roleUpdateRoute, roleDeleteRoute } from '@/modules/auth/server/admin-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = roleGetRoute;
export const PATCH = roleUpdateRoute;
export const DELETE = roleDeleteRoute;
