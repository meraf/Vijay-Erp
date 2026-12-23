import { reasonsListRoute, reasonSaveRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = reasonsListRoute;
export const POST = reasonSaveRoute;
