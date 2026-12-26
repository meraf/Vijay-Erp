import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { zipStore } from './zip';

describe('zipStore', () => {
  it('writes files another ZIP reader opens, with their names and bytes', async () => {
    const files = [
      { name: 'WB-2026-000001.pdf', body: new TextEncoder().encode('first') },
      { name: 'दूसरा.pdf', body: new Uint8Array([0, 1, 2, 255]) },
    ];
    const zip = await JSZip.loadAsync(zipStore(files, new Date('2026-12-26T10:00:00Z')), { checkCRC32: true });
    expect(Object.keys(zip.files)).toEqual(files.map((f) => f.name));
    for (const f of files) expect([...await zip.file(f.name)!.async('uint8array')]).toEqual([...f.body]);
  });
  it('writes a valid empty archive', async () => expect(Object.keys((await JSZip.loadAsync(zipStore([]))).files)).toEqual([]));
});
