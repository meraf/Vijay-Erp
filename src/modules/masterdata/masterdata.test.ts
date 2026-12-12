import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { assertSafeKey, storageKey } from '@/adapters/storage/key';
import { createLocalStorage } from '@/adapters/storage/local';
import { convertQuantity, type Unit } from './lib/convert';
import { localizedName } from './lib/names';

it('converts units, including by item weight', () => {
  const t: Unit = { code: 't', dimension: 'mass', factor: '1000' };
  const kg: Unit = { code: 'kg', dimension: 'mass', factor: '1' };
  const bundle: Unit = { code: 'bundle', dimension: 'count', factor: null };
  expect(convertQuantity('1.5', t, kg)).toBe('1500.000');
  expect(convertQuantity('2', bundle, kg, { kgPerMetre: '0.888', standardLengthM: '12', bundlePieces: 10 })).toBe('213.120');
  expect(() => convertQuantity('1', bundle, kg)).toThrow('no_conversion');
  expect(localizedName({ names: { en: 'Rod', am: ' ' } }, 'am')).toBe('Rod');
});
it('stores files safely', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'store-'));
  const storage = createLocalStorage(dir);
  const key = storageKey('logo', 'PNG');
  await storage.put({ key, body: new Uint8Array([1, 2, 3]), contentType: 'image/png' });
  expect([...(await storage.get(key))]).toEqual([1, 2, 3]);
  expect(await storage.list('logo/')).toEqual([key]);
  await expect(storage.put({ key, body: new Uint8Array(), contentType: 'x', sha256: '0' })).rejects.toThrow('checksum_mismatch');
  for (const bad of ['../x', 'a/../b', '/a', 'a\\b', 'a//b']) expect(() => assertSafeKey(bad)).toThrow();
  await rm(dir, { recursive: true });
});
