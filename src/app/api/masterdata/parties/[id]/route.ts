import { partyGetRoute, partyUpdateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = partyGetRoute;
export const PATCH = partyUpdateRoute;
