import { shiftsListRoute, shiftSaveRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = shiftsListRoute;
export const POST = shiftSaveRoute;
