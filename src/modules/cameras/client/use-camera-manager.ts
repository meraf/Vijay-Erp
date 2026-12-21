'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { CAMERA_SLOTS } from '../lib/slots';
import { createCameraManager, type SlotView, type Snapshot } from './manager';
import { loadAssigned } from './station';

const empty = (): Snapshot => ({
  slots: Object.fromEntries(CAMERA_SLOTS.map((s) => [s, { state: 'unassigned', attempt: 0 } as SlotView])) as Snapshot['slots'],
  unknown: [],
  permissionDenied: false,
});

/** Live cameras of one station. `ready` is false until assignments are loaded; `error` is an API error code. */
export function useCameraManager(stationId: string | null) {
  const [snapshot, setSnapshot] = useState<Snapshot>(empty);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCamera, setNewCamera] = useState<Snapshot['unknown'][number] | null>(null);
  const [version, setVersion] = useState(0);
  const manager = useRef<ReturnType<typeof createCameraManager> | null>(null);
  const supported = typeof navigator === 'undefined' || !!navigator.mediaDevices;

  useEffect(() => {
    if (!stationId) return;
    let cancelled = false;
    setReady(false);
    setError(null);
    setNewCamera(null);
    setSnapshot(empty());
    loadAssigned(stationId).then(
      (assigned) => {
        if (cancelled) return;
        manager.current = createCameraManager(stationId, assigned, setSnapshot, { onNewCamera: setNewCamera });
        setReady(true);
        void manager.current.start();
      },
      (e) => { if (!cancelled) setError(e instanceof ApiError ? e.code : 'server_error'); },
    );
    return () => { cancelled = true; manager.current?.stop(); manager.current = null; };
  }, [stationId, version]);

  return {
    ...snapshot,
    ready,
    error,
    supported,
    /** Cleared by itself when the camera is unplugged or assigned. */
    newCamera: newCamera && snapshot.unknown.some((c) => c.fingerprint === newCamera.fingerprint) ? newCamera : null,
    dismissNewCamera: useCallback(() => setNewCamera(null), []),
    captureAll: useCallback(async () => (manager.current ? manager.current.captureAll() : []), []),
    reconnect: useCallback(() => manager.current?.reconnect(), []),
    /** Call after assigning or clearing a slot. */
    reload: useCallback(() => setVersion((v) => v + 1), []),
  };
}
