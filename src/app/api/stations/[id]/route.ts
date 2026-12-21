import { stationDelete, stationUpdate } from '@/modules/cameras/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const PATCH = stationUpdate;
export const DELETE = stationDelete;
