import { sheetsListRoute, sheetCreateRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = sheetsListRoute;
export const POST = sheetCreateRoute;
