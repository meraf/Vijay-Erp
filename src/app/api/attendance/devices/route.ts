import { devicesListRoute, deviceRegisterRoute } from '@/modules/attendance/server/device-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = devicesListRoute;
export const POST = deviceRegisterRoute;
