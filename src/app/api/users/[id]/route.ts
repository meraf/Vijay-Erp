import { userGetRoute, userUpdateRoute } from '@/modules/auth/server/admin-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = userGetRoute;
export const PATCH = userUpdateRoute;
