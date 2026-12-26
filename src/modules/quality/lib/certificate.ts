import { z } from 'zod';
import { canonicalJson } from '@/lib/hash';
import { add, toDb } from '@/lib/decimal';
import type { Names } from '@/modules/masterdata/lib/names';
import { GENESIS_HASH, sha256Sync, signingInput, verifyText } from './signing';
import type { FrozenParam, ParamGroup } from './types';

export type CertificateStatus = 'valid' | 'superseded' | 'revoked';
export const CERT_CONTENT_VERSION = 1;

const uuid = z.string().uuid();
const bundlesOrRange = (v: { bundleIds?: unknown; range?: unknown }) => !(v.bundleIds && v.range);
/** Plain object (no refinement) so it can still be `.omit()`ted; zod 4 refuses `.omit()` on refined objects. */
const issueCertificateBase = z.object({
  inspectionId: uuid,
  customerPartyId: uuid.nullish(),
  orderRef: z.string().trim().max(120).nullish(),
  bundleIds: z.array(uuid).min(1).max(2000).optional(),
  range: z.object({ from: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40) }).optional(),
  /** Client-generated id so a retried request cannot issue twice. */
  id: uuid.optional(),
});
export const issueCertificateSchema = issueCertificateBase.refine(bundlesOrRange, { message: 'bundles_both' });
export const supersedeCertificateSchema = issueCertificateBase.omit({ inspectionId: true, id: true }).extend({
  reason: z.string().trim().min(3).max(500),
  id: uuid.optional(),
}).refine(bundlesOrRange, { message: 'bundles_both' });
export const revokeCertificateSchema = z.object({ reason: z.string().trim().min(3).max(500) });

export interface CertParamLine {
  key: string; names: Names; group: ParamGroup; unit: string | null; decimals: number; comparison: string;
  limitMin: string | null; limitMax: string | null; expectedText: string | null;
  samples: { sampleNo: number; value: string; result: string }[];
  status: 'pass' | 'fail' | 'reported';
}
export interface CertificateContent {
  v: number;
  number: string;
  version: number;
  issuedAt: string;
  company: { legalName: Names; address: Names; taxIds: { label: string; value: string }[] };
  customer: { id: string; code: string; names: Names } | null;
  orderRef: string | null;
  product: { id: string; code: string; names: Names; grade: string | null };
  standardText: string;
  template: { id: string; version: number };
  batch: { id: string; batchNo: string; heatNumber: string | null; rollingBatchRef: string | null };
  inspection: { id: string; number: string; sampleRefs: string | null; overall: string; submittedAt: string | null };
  bundles: { bundleNo: string; pieces: number; weightKg: string }[];
  totals: { bundles: number; pieces: number; weightKg: string };
  chemical: CertParamLine[];
  mechanical: CertParamLine[];
  other: CertParamLine[];
  decisions: { decision: string; reason: string; decidedAt: string }[];
  approver: { id: string; name: string; approvedAt: string };
  supersedes: { number: string; version: number; reason: string } | null;
  /** Footer setting at the time of issue; frozen and signed with the rest. Absent when none was set. */
  footer?: Names;
}

/** One table line per parameter of the frozen template, with every sample's value and verdict. */
export function buildParamLines(params: readonly FrozenParam[], values: readonly { key: string; sampleNo: number; rawValue: string; result: string }[]): CertParamLine[] {
  return [...params].sort((a, b) => a.sort - b.sort).map((p) => {
    const samples = values.filter((v) => v.key === p.key).sort((a, b) => a.sampleNo - b.sampleNo).map((v) => ({ sampleNo: v.sampleNo, value: v.rawValue, result: v.result }));
    const status = samples.some((s) => s.result === 'fail') ? 'fail' : samples.some((s) => s.result === 'pass') ? 'pass' : 'reported';
    return { key: p.key, names: p.names, group: p.group, unit: p.unit, decimals: p.decimals, comparison: p.comparison, limitMin: p.limitMin, limitMax: p.limitMax, expectedText: p.expectedText, samples, status };
  });
}

export function sumBundles(bundles: readonly { pieces: number; weightKg: string }[]) {
  return { bundles: bundles.length, pieces: bundles.reduce((n, b) => n + b.pieces, 0), weightKg: toDb(bundles.reduce((s, b) => add(s, b.weightKg), add('0', '0'))) };
}

/** Human summary stored in `certificates.bundles_covered`: first..last (n) or the single number. */
export function bundlesSummary(nos: readonly string[]): string {
  const sorted = [...nos].sort();
  if (sorted.length === 0) return '';
  return sorted.length === 1 ? sorted[0]! : `${sorted[0]}..${sorted[sorted.length - 1]} (${sorted.length})`;
}

export const hashContent = (content: unknown): string => sha256Sync(canonicalJson(content));

export interface CertRecord {
  number: string; version: number; status: CertificateStatus; content: unknown; contentHash: string; signature: string; prevCertificateHash: string;
}
export type Authenticity = 'authentic' | 'altered';

/** Recomputes the hash from the stored content and checks the Ed25519 signature. Any changed byte makes it `altered`. */
export function checkAuthenticity(rec: CertRecord, publicPem: string | null): { authenticity: Authenticity; reasons: string[] } {
  const reasons: string[] = [];
  let hash = '';
  try { hash = hashContent(rec.content); } catch { reasons.push('content_unreadable'); }
  if (hash && hash !== rec.contentHash) reasons.push('hash_mismatch');
  const c = rec.content as Partial<CertificateContent> | null;
  if (!c || c.number !== rec.number || c.version !== rec.version) reasons.push('identity_mismatch');
  if (!publicPem) reasons.push('key_missing');
  else if (!verifyText(signingInput({ number: rec.number, version: rec.version, contentHash: rec.contentHash, prevCertificateHash: rec.prevCertificateHash }), rec.signature, publicPem)) reasons.push('signature_invalid');
  return { authenticity: reasons.length === 0 ? 'authentic' : 'altered', reasons };
}

/** Allowed status moves. Superseded and revoked are one-way; a revoked certificate never changes again. */
export const CERT_TRANSITIONS: Record<CertificateStatus, readonly CertificateStatus[]> = { valid: ['superseded', 'revoked'], superseded: ['revoked'], revoked: [] };
export const canMove = (from: CertificateStatus, to: CertificateStatus) => CERT_TRANSITIONS[from].includes(to);
export { GENESIS_HASH };
