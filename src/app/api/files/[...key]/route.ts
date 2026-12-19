import { filesDeleteRoute, filesGetRoute } from '@/modules/files/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = filesGetRoute;
export const DELETE = filesDeleteRoute;
