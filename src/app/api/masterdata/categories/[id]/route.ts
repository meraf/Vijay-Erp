import { categoryGetRoute, categoryUpdateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = categoryGetRoute;
export const PATCH = categoryUpdateRoute;
