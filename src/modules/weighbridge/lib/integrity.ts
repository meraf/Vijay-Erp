import type { Storage } from '@/adapters/storage/types';
import { canonicalJson, sha256Hex } from '@/lib/hash';

export type IntegrityStatus = 'ok' | 'altered' | 'missing';
export interface EvidenceRef {
  transactionId: string; reportNo: string; passNo: number; slot: string;
  evidenceId: string; storageKey: string | null; sha256: string | null;
}
export interface IntegrityResult extends EvidenceRef { status: IntegrityStatus; actualSha256: string | null }
export interface IntegritySummary {
  results: IntegrityResult[];
  counts: Record<IntegrityStatus, number>;
  /** SHA-256 over every result line, printed on the exported summary. */
  digest: string;
}

/** Re-reads each stored picture. A read failure other than "not there" is thrown, never reported as missing. */
export async function checkEvidence(refs: EvidenceRef[], storage: Pick<Storage, 'exists' | 'get'>): Promise<IntegritySummary> {
  const results: IntegrityResult[] = [];
  const counts: Record<IntegrityStatus, number> = { ok: 0, altered: 0, missing: 0 };
  for (const ref of refs) {
    let status: IntegrityStatus = 'missing';
    let actualSha256: string | null = null;
    if (ref.storageKey && (await storage.exists(ref.storageKey))) {
      actualSha256 = await sha256Hex(await storage.get(ref.storageKey));
      // No capture-time hash means the picture cannot be proven, so it is not OK.
      status = ref.sha256?.toLowerCase() === actualSha256 ? 'ok' : 'altered';
    }
    counts[status] += 1;
    results.push({ ...ref, status, actualSha256 });
  }
  return { results, counts, digest: await sha256Hex(canonicalJson(results)) };
}
