import { punchesListRoute, manualPunchRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = punchesListRoute;
export const POST = manualPunchRoute;
