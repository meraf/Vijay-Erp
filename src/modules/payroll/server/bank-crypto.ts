import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { PayrollError } from '../lib/engine';

/** AES-256-GCM for bank details at rest. Stored form: v1.<iv>.<tag>.<data> (base64url). */
function keyFrom(secret: string | undefined) {
  if (!secret || secret.length < 32) throw new PayrollError('secret_missing');
  return Buffer.from(hkdfSync('sha256', secret, 'payroll', 'bank-details', 32));
}

/** employeeId is authenticated, so a ciphertext copied to another employee fails to open. */
export function encryptBank(plain: string, employeeId: string, secret: string | undefined): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFrom(secret), iv).setAAD(Buffer.from(employeeId));
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', ...[iv, c.getAuthTag(), data].map((b) => b.toString('base64url'))].join('.');
}

export function decryptBank(stored: string, employeeId: string, secret: string | undefined): string {
  const key = keyFrom(secret);
  const [v, iv, tag, data] = stored.split('.').map((s, n) => (n ? Buffer.from(s, 'base64url') : s));
  try {
    if (v !== 'v1') throw new Error('version');
    const d = createDecipheriv('aes-256-gcm', key, iv as Buffer, { authTagLength: 16 })
      .setAAD(Buffer.from(employeeId)).setAuthTag(tag as Buffer);
    return Buffer.concat([d.update(data as Buffer), d.final()]).toString('utf8');
  } catch {
    throw new PayrollError('bank_unreadable');
  }
}
