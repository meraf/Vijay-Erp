import type { CameraSlotKey } from './slots';

export interface SeenCamera { deviceId: string; label: string }
export interface SavedCamera { slot: CameraSlotKey; fingerprint: string }

const signature = (label: string) => label.trim().toLowerCase().replace(/\s+/g, ' ');

/** groupId is left out on purpose: browsers may change it between sessions. */
export const fingerprint = (c: SeenCamera) => JSON.stringify([c.deviceId, signature(c.label)]);

export function matchCameras(seen: SeenCamera[], saved: SavedCamera[]) {
  const connected: Partial<Record<CameraSlotKey, string>> = {};
  const free = new Map(seen.map((c) => [c.deviceId, c]));
  const parsed = saved.map((s) => {
    const [deviceId, label] = JSON.parse(s.fingerprint) as [string, string];
    return { slot: s.slot, deviceId, label };
  });
  for (const s of parsed) {
    if (free.delete(s.deviceId)) connected[s.slot] = s.deviceId;
  }
  // The deviceId can change (site data cleared). Fall back to the label only when it is unambiguous.
  for (const s of parsed) {
    if (connected[s.slot] || !s.label) continue;
    const same = [...free.values()].filter((c) => signature(c.label) === s.label);
    const wanted = parsed.filter((p) => !connected[p.slot] && p.label === s.label);
    const [only] = same;
    if (only && same.length === 1 && wanted.length === 1) {
      connected[s.slot] = only.deviceId;
      free.delete(only.deviceId);
    }
  }
  return {
    connected,
    unknown: [...free.values()],
    lost: parsed.filter((s) => !connected[s.slot]).map((s) => s.slot),
  };
}
