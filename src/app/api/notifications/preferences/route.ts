import { preferencesDeleteRoute, preferencesGetRoute, preferencesPutRoute } from '@/modules/notifications/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = preferencesGetRoute;
export const PUT = preferencesPutRoute;
export const DELETE = preferencesDeleteRoute;
