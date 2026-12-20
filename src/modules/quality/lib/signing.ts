import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, scryptSync, sign, verify, type KeyObject } from 'node:crypto';

/** Ed25519 signing and AES-256-GCM key protection. Pure Node `crypto`; no database, no environment access. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
export const GENESIS_HASH = '0'.repeat(64);
const SALT = 'rebar-erp/signing-key/v1';

export interface KeyPairPem { publicKey: string; privateKey: string }

export function generateKeyPair(): KeyPairPem {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicKey: publicKey.export({ type: 'spki', format: 'pem' }) as string, privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };
}

const derive = (secret: string) => scryptSync(secret, SALT, 32);

/** `v1:<iv>:<tag>:<ciphertext>` (base64). A wrong secret fails the GCM tag check instead of yielding garbage. */
export function encryptPrivateKey(privatePem: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive(secret), iv);
  const body = Buffer.concat([cipher.update(privatePem, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
}

export function decryptPrivateKey(stored: string, secret: string): string {
  const [version, iv, tag, body] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('signing_key_format');
  const decipher = createDecipheriv('aes-256-gcm', derive(secret), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
}

/** `CERT_SIGNING_PRIVATE_KEY` may hold the PEM (with real or escaped newlines) or the base64 of the PEM. */
export function parsePrivateKeyEnv(value: string): { privatePem: string; publicPem: string } {
  const trimmed = value.trim().replace(/\\n/g, '\n');
  const pem = trimmed.includes('BEGIN') ? trimmed : Buffer.from(trimmed, 'base64').toString('utf8');
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('signing_key_not_ed25519');
  return { privatePem: key.export({ type: 'pkcs8', format: 'pem' }) as string, publicPem: createPublicKey(key).export({ type: 'spki', format: 'pem' }) as string };
}

/** What the signature covers. Binds the content hash to the certificate number, version and its place in the chain. */
export const signingInput = (c: { number: string; version: number; contentHash: string; prevCertificateHash: string }) =>
  `rebar-cert/1|${c.number}|${c.version}|${c.contentHash}|${c.prevCertificateHash}`;

export const signText = (text: string, privatePem: string | KeyObject): string =>
  sign(null, Buffer.from(text, 'utf8'), typeof privatePem === 'string' ? createPrivateKey(privatePem) : privatePem).toString('base64');

export function verifyText(text: string, signatureB64: string, publicPem: string): boolean {
  try {
    return verify(null, Buffer.from(text, 'utf8'), createPublicKey(publicPem), Buffer.from(signatureB64, 'base64'));
  } catch {
    return false;
  }
}

export const newVerifyToken = (): string => randomBytes(16).toString('base64url'); // 128 bits, 22 characters
export const sha256Sync = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
