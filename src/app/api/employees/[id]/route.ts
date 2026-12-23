import { employeeGetRoute, employeeUpdateRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = employeeGetRoute;
export const PUT = employeeUpdateRoute;
