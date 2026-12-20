import { describe, expect, it } from 'vitest';
import { GENESIS_HASH, TOKEN_RE, decryptPrivateKey, encryptPrivateKey, generateKeyPair, newVerifyToken, parsePrivateKeyEnv, signText, signingInput, verifyText } from './signing';

describe('signing', () => {
  const pair = generateKeyPair();
  it('signs and verifies, and rejects a changed message or another key', () => {
    const sig = signText('hello', pair.privateKey);
    expect(verifyText('hello', sig, pair.publicKey)).toBe(true);
    expect(verifyText('hellp', sig, pair.publicKey)).toBe(false);
    expect(verifyText('hello', sig, generateKeyPair().publicKey)).toBe(false);
    expect(verifyText('hello', 'not-a-signature', pair.publicKey)).toBe(false);
  });
  it('protects the private key with AES-256-GCM and the secret', () => {
    const secret = 'a'.repeat(32);
    const stored = encryptPrivateKey(pair.privateKey, secret);
    expect(stored.startsWith('v1:')).toBe(true);
    expect(stored).not.toContain('PRIVATE KEY');
    expect(decryptPrivateKey(stored, secret)).toBe(pair.privateKey);
    expect(() => decryptPrivateKey(stored, 'b'.repeat(32))).toThrow();
    const parts = stored.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptPrivateKey(parts.join(':'), secret)).toThrow();
    expect(encryptPrivateKey(pair.privateKey, secret)).not.toBe(stored); // fresh IV every time
  });
  it('accepts CERT_SIGNING_PRIVATE_KEY as PEM, escaped PEM or base64, and refuses other key types', () => {
    const a = parsePrivateKeyEnv(pair.privateKey);
    expect(a.publicPem.trim()).toBe(pair.publicKey.trim());
    expect(parsePrivateKeyEnv(pair.privateKey.replace(/\n/g, '\\n')).publicPem.trim()).toBe(pair.publicKey.trim());
    expect(parsePrivateKeyEnv(Buffer.from(pair.privateKey).toString('base64')).publicPem.trim()).toBe(pair.publicKey.trim());
    expect(() => parsePrivateKeyEnv('garbage')).toThrow();
  });
  it('makes 128-bit url-safe tokens that do not repeat', () => {
    const tokens = new Set(Array.from({ length: 200 }, newVerifyToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(TOKEN_RE.test(t)).toBe(true);
  });
  it('binds number, version, hash and chain position into the signed text', () => {
    const base = { number: 'CRT-2026-000001', version: 1, contentHash: 'a'.repeat(64), prevCertificateHash: GENESIS_HASH };
    expect(signingInput(base)).not.toBe(signingInput({ ...base, version: 2 }));
    expect(signingInput(base)).not.toBe(signingInput({ ...base, prevCertificateHash: 'b'.repeat(64) }));
  });
});
