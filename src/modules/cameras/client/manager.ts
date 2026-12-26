import { stillUrl } from '@/adapters/gateway';
import { fingerprint, matchCameras, type SeenCamera } from '../lib/match';
import { backoffMs, nextLink, type CameraEvent, type Link } from '../lib/reconnect';
import { CAMERA_SLOTS, type CameraSlotKey } from '../lib/slots';
import { browserDeps, captureStills, PREVIEW, prepareStream, prepareUrl, type CaptureDeps, type CaptureResult, type Shutter } from './capture';

export interface Assigned { slot: CameraSlotKey; sourceType: 'usb' | 'gateway' | 'url'; fingerprint: string; url?: string | null }
export interface SlotView extends Link { stream?: MediaStream; url?: string }
export interface Snapshot { slots: Record<CameraSlotKey, SlotView>; unknown: (SeenCamera & { fingerprint: string })[]; permissionDenied: boolean }
export interface ManagerOptions {
  /** Called once per plugged-in camera that no slot knows. */
  onNewCamera?: (camera: Snapshot['unknown'][number]) => void;
  deps?: CaptureDeps;
  prepare?: (slot: CameraSlotKey, view: SlotView) => Promise<Shutter>;
}
const post = (path: string, body: unknown) =>
  fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);

/** Keeps the four slots of one station live: finds devices, opens streams, retries with backoff, reports health. */
export function createCameraManager(stationId: string, assigned: Assigned[], onChange: (s: Snapshot) => void, options: ManagerOptions = {}) {
  const slots = Object.fromEntries(CAMERA_SLOTS.map((s) => [s, { state: 'unassigned', attempt: 0 }])) as Record<CameraSlotKey, SlotView>;
  const timers = new Map<CameraSlotKey, ReturnType<typeof setTimeout>>();
  const down = new Set<CameraSlotKey>();
  const opening = new Set<CameraSlotKey>();
  let unknown: Snapshot['unknown'] = [];
  let permissionDenied = false;
  let granted = false;
  let scanned = false;
  let shooting: Promise<CaptureResult[]> | undefined;
  const gone = new Set<CameraSlotKey>();
  const announced = new Set<string>();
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
    if (!stopped && slots[a.slot].state !== 'lost') timers.set(a.slot, setTimeout(() => { timers.delete(a.slot); void scan(); }, backoffMs(slots[a.slot].attempt)));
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
          img.src = `${stillUrl(url)}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
        });
        slots[a.slot] = { ...slots[a.slot], url };
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { ...PREVIEW, deviceId: { exact: deviceId! } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        stream.getVideoTracks()[0]!.onended = () => { release(a.slot); gone.add(a.slot); move(a, 'device_gone'); };
        slots[a.slot] = { ...slots[a.slot], stream };
      }
      move(a, 'stream_ok');
    } catch {
      fail(a);
    } finally {
      opening.delete(a.slot);
    }
  }

  /** Labels and device ids are only listed after the user allows camera access. */
  async function askPermission() {
    if (granted || permissionDenied) return;
    try {
      (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop());
      granted = true;
    } catch (e) { permissionDenied = (e as Error).name === 'NotAllowedError'; }
  }

  async function scan() {
    if (stopped) return;
    await askPermission();
    const devices = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    if (stopped) return;
    const seen = devices.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => ({ deviceId: d.deviceId, label: d.label }));
    const match = matchCameras(seen, assigned.filter((a) => a.sourceType === 'usb'));
    unknown = match.unknown.map((c) => ({ ...c, fingerprint: fingerprint(c) }));
    for (const key of announced) if (!unknown.some((c) => c.fingerprint === key)) announced.delete(key);
    for (const camera of unknown) {
      if (announced.has(camera.fingerprint)) continue;
      announced.add(camera.fingerprint);
      // Spare cameras already present at page load are offered but not logged on every visit.
      if (scanned) void post('/api/cameras/events', { stationId, slot: null, event: 'detected', fingerprint: camera.fingerprint });
      options.onNewCamera?.(camera);
    }
    scanned = true;
    for (const a of assigned) {
      const deviceId = match.connected[a.slot];
      if (a.sourceType === 'usb') {
        if (permissionDenied) continue;
        if (!deviceId) {
          release(a.slot);
          gone.add(a.slot);
          if (slots[a.slot].state !== 'lost') move(a, 'device_gone');
          continue;
        }
        if (gone.delete(a.slot)) move(a, 'device_back');
      }
      if (slots[a.slot].state !== 'lost' && !timers.has(a.slot)) void open(a, deviceId);
    }
    emit();
  }

  /** A plug event gives slots that gave up, or are waiting to retry, another try at once. */
  const onDevices = () => {
    timers.forEach(clearTimeout);
    timers.clear();
    assigned.forEach((a) => { if (slots[a.slot].state === 'lost' && !gone.has(a.slot)) move(a, 'assigned'); });
    void scan();
  };

  async function shoot() {
    return captureStills(assigned.map((a) => {
      const view = slots[a.slot];
      const base = { slot: a.slot, fingerprint: a.fingerprint };
      if (view.state !== 'connected' || !(view.stream || view.url)) {
        return { ...base, missing: permissionDenied && a.sourceType === 'usb' ? ('permission_denied' as const) : ('not_connected' as const) };
      }
      return {
        ...base,
        prepare: () => options.prepare?.(a.slot, view) ?? (view.stream ? prepareStream(view.stream) : prepareUrl(stillUrl(view.url!))),
        // An unplugged USB camera reports itself; a URL camera only fails when asked for a picture.
        onFail: a.sourceType === 'usb' ? undefined : () => fail(a),
      };
    }), options.deps ?? browserDeps);
  }
  return {
    async start() {
      assigned.forEach((a) => move(a, 'assigned'));
      navigator.mediaDevices?.addEventListener('devicechange', onDevices);
      await scan();
      beat = setInterval(() => {
        const list = assigned.map((a) => ({ slot: a.slot, status: slots[a.slot].state }));
        if (list.length) void post('/api/cameras/heartbeat', { stationId, slots: list });
      }, 30_000);
    },
    /** Manual retry, also for a slot that gave up. */
    reconnect() {
      permissionDenied = false;
      timers.forEach(clearTimeout);
      timers.clear();
      gone.clear();
      assigned.forEach((a) => { release(a.slot); move(a, 'assigned'); });
      void scan();
    },
    /** Stills from every assigned camera at the same instant; a second tap joins the running capture. */
    captureAll: () => (shooting ??= shoot().finally(() => { shooting = undefined; })),
    stop() {
      stopped = true;
      clearInterval(beat);
      timers.forEach(clearTimeout);
      navigator.mediaDevices?.removeEventListener('devicechange', onDevices);
      CAMERA_SLOTS.forEach(release);
    },
  };
}
