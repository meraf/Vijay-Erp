// Registered terminals (serial -> ERP device token, encrypted at rest) and the last upload stamp of each.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { replaceFile, writeDurably } from './queue.ts';

export interface Device { serial: string; token: string | null; stamp: string; lastSeenAt: string | null }
const MAX_UNKNOWN = 50;

export function openDevices(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const keyFile = join(dir, 'devices.key');
  if (!existsSync(keyFile)) writeDurably(keyFile, randomBytes(32).toString('hex'), 'w');
  const key = Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'hex');
  const file = join(dir, 'devices.enc');

  const read = (): Device[] => {
    if (!existsSync(file)) return [];
    const raw = readFileSync(file);
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12)).setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString()) as Device[];
  };
  const devices = new Map(read().map((d) => [d.serial, d]));
  const unknown = new Map<string, string>();

  const save = () => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(JSON.stringify([...devices.values()])), c.final()]);
    replaceFile(file, Buffer.concat([iv, c.getAuthTag(), body]));
  };

  return {
    get: (serial: string) => devices.get(serial),
    list: () => [...devices.values()],
    unknown: () => [...unknown].map(([serial, lastSeenAt]) => ({ serial, lastSeenAt })),
    register(serial: string, token: string) {
      devices.set(serial, { serial, token, stamp: devices.get(serial)?.stamp ?? 'None', lastSeenAt: unknown.get(serial) ?? devices.get(serial)?.lastSeenAt ?? null });
      unknown.delete(serial);
      save();
    },
    remove(serial: string) {
      const had = devices.delete(serial);
      if (had) save();
      return had;
    },
    /** Returns the registered device; remembers unregistered serials so an admin can add them. */
    seen(serial: string, now = new Date()) {
      const device = devices.get(serial);
      if (device) device.lastSeenAt = now.toISOString();
      else if (unknown.has(serial) || unknown.size < MAX_UNKNOWN) unknown.set(serial, now.toISOString());
      return device;
    },
    stamp(serial: string, stamp: string) {
      const device = devices.get(serial);
      if (!device || device.stamp === stamp || !/^\d{1,20}$/.test(stamp)) return;
      device.stamp = stamp;
      save();
    },
  };
}
export type Devices = ReturnType<typeof openDevices>;
