import { employeesListRoute, employeeCreateRoute } from '@/modules/attendance/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = employeesListRoute;
export const POST = employeeCreateRoute;
