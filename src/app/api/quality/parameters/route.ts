import { parameterCreateRoute, parametersListRoute } from '@/modules/quality/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = parametersListRoute;
export const POST = parameterCreateRoute;
