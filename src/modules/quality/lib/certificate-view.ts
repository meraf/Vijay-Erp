import type { CertificateContent } from './certificate';

/** Human verification page a certificate's QR code opens, in the language the certificate was printed in. */
export function verifyPageUrl(baseUrl: string, locale: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${locale}/verify/${token}`;
}

/** First 16 hex digits in groups of four: short enough to read out over the phone and compare. */
export function shortHash(hash: string): string {
  return (hash.slice(0, 16).match(/.{1,4}/g) ?? []).join(' ').toUpperCase();
}

/**
 * True only when the inspection passed outright and no printed line failed. A lot released by a recorded
 * decision (concession) is never announced as conforming.
 */
export function allTestsConform(c: Pick<CertificateContent, 'chemical' | 'mechanical' | 'other' | 'inspection'>): boolean {
  const lines = [...c.chemical, ...c.mechanical, ...c.other];
  return c.inspection.overall === 'pass' && lines.some((l) => l.status === 'pass') && lines.every((l) => l.status !== 'fail');
}
