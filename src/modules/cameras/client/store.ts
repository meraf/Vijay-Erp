'use client';
import { useSyncExternalStore } from 'react';
import type { useCameraManager } from './use-camera-manager';

/** The header widget owns the only camera manager; pages read it from here. */
export type Cameras = ReturnType<typeof useCameraManager> & { stationId: string; assign(fingerprint: string): void };
let value: Cameras | null = null;
let station: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const publish = (next: Cameras | null) => { value = next; emit(); };
export const selectStation = (id: string) => { station = id; emit(); };
export const useCameras = () => useSyncExternalStore(subscribe, () => value, () => null);
export const useSelectedStation = () => useSyncExternalStore(subscribe, () => station, () => null);
