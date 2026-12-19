import { rolesListRoute, roleCreateRoute } from '@/modules/auth/server/admin-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = rolesListRoute;
export const POST = roleCreateRoute;
