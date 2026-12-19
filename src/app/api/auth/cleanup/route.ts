import { cleanupRoute } from '@/modules/auth/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = cleanupRoute;
export const POST = cleanupRoute;
