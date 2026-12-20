import { parameterDeleteRoute, parameterGetRoute, parameterUpdateRoute } from '@/modules/quality/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = parameterGetRoute;
export const PATCH = parameterUpdateRoute;
export const DELETE = parameterDeleteRoute;
