import { applyCameraConfig } from './capture';
import { ApiError, apiFetch } from '@/lib/api/client';
import type { Assigned } from './manager';

export interface Station { id: string; name: string; kind: 'weighbridge' | 'gate' | 'other' }
const STATION = 'rebar.cameras.station';
const cache = (id: string) => `rebar.cameras.assigned.${id}`;
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode: asked again next visit */ } };

export const getStationId = () => read(STATION);
export const setStationId = (id: string) => write(STATION, id);
export const listStations = () => apiFetch<Station[]>('/api/stations');
export const createStation = (name: string) => apiFetch<Station>('/api/stations', { method: 'POST', body: { name }, mutationId: true });

/** The last known assignments keep the cameras working while the server is unreachable. */
export async function loadAssigned(stationId: string): Promise<Assigned[]> {
  try {
    await apiFetch<Parameters<typeof applyCameraConfig>[0]>('/api/cameras/config').then(applyCameraConfig).catch(() => undefined);
    const list = await apiFetch<Assigned[]>(`/api/stations/${stationId}/cameras`);
    write(cache(stationId), JSON.stringify(list));
    return list;
  } catch (error) {
    const saved = error instanceof ApiError && error.unreachable ? read(cache(stationId)) : null;
    if (saved) return JSON.parse(saved) as Assigned[];
    throw error;
  }
}
