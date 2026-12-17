import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@/lib/hash';
import { checkEvidence, type EvidenceRef } from './lib/integrity';

const photo = new Uint8Array([255, 216, 1, 2, 3, 255, 217]);
const store = (files: Record<string, Uint8Array>) => ({
  exists: async (k: string) => k in files,
  get: async (k: string) => files[k]!,
});
const ref = async (key: string): Promise<EvidenceRef> => ({
  transactionId: 't', reportNo: 'WB-1', passNo: 1, slot: 'front', evidenceId: key, storageKey: key, sha256: await sha256Hex(photo),
});

describe('evidence integrity', () => {
  it('reports ok, altered (one flipped bit) and missing', async () => {
    const flipped = photo.slice();
    flipped[3]! ^= 1;
    const out = await checkEvidence([await ref('a'), await ref('b'), await ref('c')], store({ a: photo, b: flipped }));
    expect(out.results.map((r) => r.status)).toEqual(['ok', 'altered', 'missing']);
    expect(out.counts).toEqual({ ok: 1, altered: 1, missing: 1 });
  });
  it('gives the same digest for the same evidence and a new one after a change', async () => {
    const refs = [await ref('a')];
    const first = await checkEvidence(refs, store({ a: photo }));
    expect((await checkEvidence(refs, store({ a: photo }))).digest).toBe(first.digest);
    expect((await checkEvidence(refs, store({}))).digest).not.toBe(first.digest);
  });
});
