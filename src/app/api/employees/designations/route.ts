import { designationsListRoute, designationSaveRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = designationsListRoute;
export const POST = designationSaveRoute;
