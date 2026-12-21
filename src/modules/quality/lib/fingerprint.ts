import { createHash } from 'node:crypto';

/** Short SHA-256 fingerprint of a public key PEM, shown on the verify page and the key document. */
export const keyFingerprint = (pem: string) => createHash('sha256').update(pem.trim()).digest('hex').slice(0, 32).match(/.{4}/g)!.join(' ');
