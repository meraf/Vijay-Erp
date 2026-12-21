import { stationCreate, stationsList } from '@/modules/cameras/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = stationsList;
export const POST = stationCreate;
