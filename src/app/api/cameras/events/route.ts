import { eventCreate, eventsList } from '@/modules/cameras/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = eventsList;
export const POST = eventCreate;
