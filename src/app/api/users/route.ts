import { usersListRoute, usersCreateRoute } from '@/modules/auth/server/admin-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = usersListRoute;
export const POST = usersCreateRoute;
