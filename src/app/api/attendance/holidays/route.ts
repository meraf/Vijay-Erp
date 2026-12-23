import { holidaysListRoute, holidaySaveRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = holidaysListRoute;
export const POST = holidaySaveRoute;
