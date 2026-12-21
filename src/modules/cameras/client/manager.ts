import { fingerprint, matchCameras, type SeenCamera } from '../lib/match';
import { backoffMs, nextLink, type CameraEvent, type Link } from '../lib/reconnect';
import { CAMERA_SLOTS, type CameraSlotKey } from '../lib/slots';

export interface Assigned { slot: CameraSlotKey; sourceType: 'usb' | 'gateway' | 'url'; fingerprint: string; url?: string | null }
export interface SlotView extends Link { stream?: MediaStream; url?: string }
export interface Snapshot { slots: Record<CameraSlotKey, SlotView>; unknown: (SeenCamera & { fingerprint: string })[]; permissionDenied: boolean }
const post = (path: string, body: unknown) =>
  fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);

/** Keeps the four slots of one station live: finds devices, opens streams, retries with backoff, reports health. */
export function createCameraManager(stationId: string, assigned: Assigned[], onChange: (s: Snapshot) => void) {
  const slots = Object.fromEntries(CAMERA_SLOTS.map((s) => [s, { state: 'unassigned', attempt: 0 }])) as Record<CameraSlotKey, SlotView>;
  const timers = new Map<CameraSlotKey, ReturnType<typeof setTimeout>>();
  const down = new Set<CameraSlotKey>();
  const opening = new Set<CameraSlotKey>();
  let unknown: Snapshot['unknown'] = [];
  let permissionDenied = false;
  let stopped = false;
  let beat: ReturnType<typeof setInterval> | undefined;
  const emit = () => onChange({ slots: { ...slots }, unknown, permissionDenied });
  const release = (slot: CameraSlotKey) => {
    slots[slot].stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    slots[slot] = { state: slots[slot].state, attempt: slots[slot].attempt };
  };
  const move = (a: Assigned, event: CameraEvent) => {
    slots[a.slot] = { ...slots[a.slot], ...nextLink(slots[a.slot], event) };
    const state = slots[a.slot].state;
    const report = (name: 'lost' | 'restored') => void post('/api/cameras/events', { stationId, slot: a.slot, event: name, fingerprint: a.fingerprint });
    if ((state === 'lost' || state === 'reconnecting') && !down.has(a.slot)) { down.add(a.slot); report('lost'); }
    if (state === 'connected' && down.delete(a.slot)) report('restored');
    emit();
  };
  const fail = (a: Assigned) => {
    release(a.slot);
    move(a, 'stream_failed');
    clearTimeout(timers.get(a.slot));
    if (!stopped && slots[a.slot].state !== 'lost') timers.set(a.slot, setTimeout(() => void scan(), backoffMs(slots[a.slot].attempt)));
  };

  async function open(a: Assigned, deviceId?: string) {
    if (opening.has(a.slot) || slots[a.slot].stream || slots[a.slot].url) return;
    opening.add(a.slot);
    try {
      if (a.sourceType !== 'usb') {
        const url = a.url ?? '';
        await new Promise<void>((resolve, reject) => {
          const img = new Image();
          const t = setTimeout(() => reject(new Error('timeout')), 8000);
          img.onload = () => { clearTimeout(t); resolve(); };
          img.onerror = () => { clearTimeout(t); reject(new Error('unreachable')); };
          img.src = `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
        });
        slots[a.slot] = { ...slots[a.slot], url };
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId! }, width: { ideal: 1280 } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        stream.getVideoTracks()[0]!.onended = () => { release(a.slot); move(a, 'device_gone'); };
        slots[a.slot] = { ...slots[a.slot], stream };
      }
      move(a, 'stream_ok');
    } catch {
      fail(a);
    } finally {
      opening.delete(a.slot);
    }
  }

  async function scan() {
    if (stopped) return;
    const devices = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    const seen = devices.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => ({ deviceId: d.deviceId, label: d.label }));
    const match = matchCameras(seen, assigned.filter((a) => a.sourceType === 'usb'));
    unknown = match.unknown.map((c) => ({ ...c, fingerprint: fingerprint(c) }));
    for (const a of assigned) {
      const deviceId = match.connected[a.slot];
      if (a.sourceType === 'usb' && !deviceId) {
        if (slots[a.slot].state !== 'lost') { release(a.slot); move(a, 'device_gone'); }
        continue;
      }
      if (slots[a.slot].state === 'lost') move(a, 'device_back');
      void open(a, deviceId);
    }
    emit();
  }

  const onDevices = () => void scan();
  return {
    async start() {
      assigned.forEach((a) => move(a, 'assigned'));
      // Labels and device ids are only listed after the user allows camera access.
      try { (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop()); }
      catch (e) { permissionDenied = (e as Error).name === 'NotAllowedError'; }
      if (stopped) return;
      navigator.mediaDevices?.addEventListener('devicechange', onDevices);
      await scan();
      beat = setInterval(() => {
        const list = assigned.map((a) => ({ slot: a.slot, status: slots[a.slot].state }));
        if (list.length) void post('/api/cameras/heartbeat', { stationId, slots: list });
      }, 30_000);
    },
    /** Manual retry, also for a slot that gave up. */
    reconnect() { assigned.forEach((a) => { release(a.slot); move(a, 'assigned'); }); void scan(); },
    stop() {
      stopped = true;
      clearInterval(beat);
      timers.forEach(clearTimeout);
      navigator.mediaDevices?.removeEventListener('devicechange', onDevices);
      CAMERA_SLOTS.forEach(release);
    },
  };
}
