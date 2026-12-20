import { describe, expect, it } from 'vitest';
import {
  CERT_TRANSITIONS, bundlesSummary, buildParamLines, canMove, checkAuthenticity, hashContent, issueCertificateSchema, revokeCertificateSchema, sumBundles, type CertRecord,
} from './certificate';
import { GENESIS_HASH, generateKeyPair, signText, signingInput } from './signing';
import type { FrozenParam } from './types';

const id = '0198a000-0000-7000-8000-000000000001';
const param = (key: string, group: FrozenParam['group'], sort: number): FrozenParam => ({
  parameterId: id, key, names: { en: key }, group, valueType: 'numeric', unit: null, decimals: 2, formula: null, comparison: 'max', limitMin: null, limitMax: '0.25', expectedText: null, sort,
});
const content = () => ({ v: 1, number: 'CRT-2026-000001', version: 1, issuedAt: '2026-12-20T10:00:00.000Z', batch: { batchNo: 'B-2026-000007', heatNumber: 'H123' }, totals: { weightKg: '1234.500' } });
function issue(c: object & { number: string; version: number }, prev = GENESIS_HASH) {
  const pair = generateKeyPair();
  const contentHash = hashContent(c);
  const rec: CertRecord = { number: c.number, version: c.version, status: 'valid', content: c, contentHash, prevCertificateHash: prev, signature: signText(signingInput({ number: c.number, version: c.version, contentHash, prevCertificateHash: prev }), pair.privateKey) };
  return { rec, pub: pair.publicKey };
}

describe('certificate authenticity', () => {
  it('is authentic when nothing changed', () => {
    const { rec, pub } = issue(content());
    expect(checkAuthenticity(rec, pub)).toEqual({ authenticity: 'authentic', reasons: [] });
  });
  it('detects a changed value inside the content', () => {
    const { rec, pub } = issue(content());
    const bad = { ...rec, content: { ...content(), batch: { batchNo: 'B-2026-000007', heatNumber: 'H124' } } };
    const r = checkAuthenticity(bad, pub);
    expect(r.authenticity).toBe('altered');
    expect(r.reasons).toContain('hash_mismatch');
  });
  it('detects a content change together with a recomputed hash, because the signature no longer matches', () => {
    const { rec, pub } = issue(content());
    const changed = { ...content(), totals: { weightKg: '9999.000' } };
    const r = checkAuthenticity({ ...rec, content: changed, contentHash: hashContent(changed) }, pub);
    expect(r.authenticity).toBe('altered');
    expect(r.reasons).toEqual(['signature_invalid']);
  });
  it('detects a changed stored hash, signature, chain link, number or version', () => {
    const { rec, pub } = issue(content());
    expect(checkAuthenticity({ ...rec, contentHash: 'f'.repeat(64) }, pub).authenticity).toBe('altered');
    expect(checkAuthenticity({ ...rec, signature: rec.signature.slice(0, -4) + 'AAAA' }, pub).authenticity).toBe('altered');
    expect(checkAuthenticity({ ...rec, prevCertificateHash: 'c'.repeat(64) }, pub).authenticity).toBe('altered');
    expect(checkAuthenticity({ ...rec, number: 'CRT-2026-000002' }, pub).authenticity).toBe('altered');
    expect(checkAuthenticity({ ...rec, version: 2 }, pub).authenticity).toBe('altered');
  });
  it('is altered when the signing key is unknown or the signature came from another key', () => {
    const { rec } = issue(content());
    expect(checkAuthenticity(rec, null).reasons).toContain('key_missing');
    expect(checkAuthenticity(rec, generateKeyPair().publicKey).authenticity).toBe('altered');
  });
  it('hashes the same content identically whatever the key order', () => {
    expect(hashContent({ a: 1, b: { c: 2, d: 3 } })).toBe(hashContent({ b: { d: 3, c: 2 }, a: 1 }));
  });
});

describe('certificate status machine', () => {
  it('only allows valid to superseded or revoked, and superseded to revoked', () => {
    expect(canMove('valid', 'superseded')).toBe(true);
    expect(canMove('valid', 'revoked')).toBe(true);
    expect(canMove('superseded', 'revoked')).toBe(true);
    expect(canMove('superseded', 'valid')).toBe(false);
    expect(canMove('superseded', 'superseded')).toBe(false);
    expect(canMove('revoked', 'valid')).toBe(false);
    expect(CERT_TRANSITIONS.revoked).toEqual([]);
  });
});

describe('content helpers', () => {
  it('builds one line per frozen parameter, in template order, with the worst verdict', () => {
    const lines = buildParamLines([param('mn', 'chemical', 2), param('c', 'chemical', 1)], [
      { key: 'c', sampleNo: 1, rawValue: '0.20', result: 'pass' }, { key: 'c', sampleNo: 2, rawValue: '0.30', result: 'fail' }, { key: 'mn', sampleNo: 1, rawValue: '0.9', result: 'pass' },
    ]);
    expect(lines.map((l) => l.key)).toEqual(['c', 'mn']);
    expect(lines[0]!.status).toBe('fail');
    expect(lines[0]!.samples.map((s) => s.value)).toEqual(['0.20', '0.30']);
    expect(lines[1]!.status).toBe('pass');
  });
  it('adds weights exactly and summarises bundle numbers', () => {
    expect(sumBundles([{ pieces: 10, weightKg: '0.100' }, { pieces: 5, weightKg: '0.200' }])).toEqual({ bundles: 2, pieces: 15, weightKg: '0.300' });
    expect(bundlesSummary(['BD-3', 'BD-1', 'BD-2'])).toBe('BD-1..BD-3 (3)');
    expect(bundlesSummary(['BD-1'])).toBe('BD-1');
  });
  it('validates input: bundles by list or range, never both; reasons are mandatory', () => {
    expect(issueCertificateSchema.safeParse({ inspectionId: id }).success).toBe(true);
    expect(issueCertificateSchema.safeParse({ inspectionId: id, bundleIds: [id], range: { from: 'a', to: 'b' } }).success).toBe(false);
    expect(issueCertificateSchema.safeParse({ inspectionId: 'x' }).success).toBe(false);
    expect(revokeCertificateSchema.safeParse({ reason: ' ' }).success).toBe(false);
  });
});
