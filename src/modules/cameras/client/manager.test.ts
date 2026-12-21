import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fingerprint } from '../lib/match';
import { backoffMs } from '../lib/reconnect';
import type { CaptureDeps, Shutter } from './capture';
import { createCameraManager, type Assigned, type ManagerOptions, type Snapshot } from './manager';

let plugged: { deviceId: string; label: string; kind: 'videoinput' }[] = [];
let failures: Record<string, number> = {};
let changed: () => void = () => undefined;
const cam = (deviceId: string, label: string) => ({ deviceId, label, kind: 'videoinput' as const });
const stream = () => { const track = { onended: null, stop: () => undefined }; return { getTracks: () => [track], getVideoTracks: () => [track] }; };
const assigned: Assigned[] = [
  { slot: 'front', sourceType: 'usb', fingerprint: fingerprint(cam('a', 'Front Cam')) },
  { slot: 'rear', sourceType: 'usb', fingerprint: fingerprint(cam('b', 'Rear Cam')) },
];
const deps: CaptureDeps = { encode: async (b) => b, measure: async () => ({ width: 1, height: 1 }), now: () => new Date(0), timeoutMs: 1000 };
const good = async (): Promise<Shutter> => ({ shoot: async () => ({ blob: new Blob(['x']), width: 1920, height: 1080 }), done: () => undefined });

async function start(options: ManagerOptions = {}) {
  let last!: Snapshot;
  const manager = createCameraManager('s', assigned, (s) => { last = s; }, { deps, prepare: good, ...options });
  await manager.start();
  await vi.advanceTimersByTimeAsync(0);
  return { manager, state: () => last };
}

beforeEach(() => {
  vi.useFakeTimers();
  plugged = [cam('a', 'Front Cam'), cam('b', 'Rear Cam')];
  failures = {};
  vi.stubGlobal('fetch', vi.fn(async () => ({})));
  vi.stubGlobal('navigator', { mediaDevices: {
    enumerateDevices: async () => plugged,
    getUserMedia: async ({ video }: { video: true | { deviceId: { exact: string } } }) => {
      const id = video === true ? '' : video.deviceId.exact;
      if (failures[id]) { failures[id] -= 1; throw new Error('busy'); }
      return stream();
    },
    addEventListener: (_: string, fn: () => void) => { changed = fn; },
    removeEventListener: () => undefined,
  } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('camera manager', () => {
  it('captures the other camera when one fails', async () => {
    const { manager } = await start({ prepare: (slot) => (slot === 'rear' ? Promise.reject(new Error('x')) : good()) });
    const result = await manager.captureAll();
    expect(result[0]).toMatchObject({ slot: 'front', width: 1920, deviceFingerprint: assigned[0]!.fingerprint });
    expect(result[1]).toEqual({ slot: 'rear', missing: 'capture_failed' });
    manager.stop();
  });

  it('times out a hung camera', async () => {
    const { manager } = await start({ prepare: (slot) => (slot === 'rear' ? new Promise<Shutter>(() => undefined) : good()) });
    const pending = manager.captureAll();
    await vi.advanceTimersByTimeAsync(1000);
    expect((await pending)[1]).toEqual({ slot: 'rear', missing: 'timeout' });
    manager.stop();
  });

  it('reconnects after the backoff', async () => {
    failures.b = 1;
    const { manager, state } = await start();
    expect(state().slots.rear.state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(backoffMs(1));
    expect(state().slots.rear.state).toBe('connected');
    manager.stop();
  });

  it('keeps the slot after a re-plug with a new device id', async () => {
    const onNewCamera = vi.fn();
    const { manager, state } = await start({ onNewCamera });
    plugged = [plugged[0]!];
    changed();
    await vi.advanceTimersByTimeAsync(0);
    expect(state().slots.rear.state).toBe('lost');
    plugged.push(cam('b2', 'Rear Cam'));
    changed();
    await vi.advanceTimersByTimeAsync(0);
    expect(state().slots.rear.state).toBe('connected');
    expect(onNewCamera).not.toHaveBeenCalled();
    plugged.push(cam('c', 'Spare'));
    changed();
    await vi.advanceTimersByTimeAsync(0);
    expect(onNewCamera).toHaveBeenCalledTimes(1);
    manager.stop();
  });
});
