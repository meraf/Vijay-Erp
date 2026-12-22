import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Saved { id: string; name: string; url: string }

export function openStore(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const secret = (name: string) => {
    const file = join(dir, name);
    const first = !existsSync(file);
    if (first) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
    return { value: readFileSync(file, 'utf8').trim(), first };
  };
  const key = Buffer.from(secret('secret.key').value, 'hex');
  const token = secret('token');
  const file = join(dir, 'cameras.enc');
  const load = (): Saved[] => {
    if (!existsSync(file)) return [];
    const raw = readFileSync(file);
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12)).setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString());
  };
  const save = (cameras: Saved[]) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(JSON.stringify(cameras)), c.final()]);
    writeFileSync(`${file}.tmp`, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  return { token: token.value, first: token.first, load, save };
}
