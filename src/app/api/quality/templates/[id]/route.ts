import { templateActiveRoute, templateGetRoute } from '@/modules/quality/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = templateGetRoute;
export const PATCH = templateActiveRoute;
