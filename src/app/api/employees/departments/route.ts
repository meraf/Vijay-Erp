import { departmentsListRoute, departmentSaveRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = departmentsListRoute;
export const POST = departmentSaveRoute;
