import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptFile, encryptFile, selectExpired } from './backup-core.mjs';

const pass = 'correct-horse-battery-staple';
let dir;
const at = (name) => join(dir, name);

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rbk-test-'));
  await writeFile(at('plain'), 'weighbridge data');
  await encryptFile(at('plain'), at('enc'), pass);
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('backup encryption', () => {
  it('round trips', async () => {
    await decryptFile(at('enc'), at('out'), pass);
    expect(await readFile(at('out'), 'utf8')).toBe('weighbridge data');
  });
  it('rejects tampering and a wrong passphrase', async () => {
    const bytes = await readFile(at('enc'));
    bytes[40] ^= 1;
    await writeFile(at('bad'), bytes);
    await expect(decryptFile(at('bad'), at('x'), pass)).rejects.toThrow('altered');
    await expect(decryptFile(at('enc'), at('y'), `${pass}!`)).rejects.toThrow('passphrase');
  });
});

describe('retention', () => {
  it('keeps only what the policy needs', () => {
    const names = ['01', '02', '03'].map((d) => `rebar-202612${d}T010000Z.rbk`);
    expect(selectExpired([...names, 'notes.txt'], { daily: 2, weekly: 0, monthly: 0 })).toEqual([names[0]]);
  });
});
