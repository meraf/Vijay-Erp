import type { Storage } from '@/adapters/storage/types';
import { db } from '@/db/client';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkEvidence, type EvidenceRef, type IntegritySummary } from '../lib/integrity';
import { need } from './common';

/** One visit, or every visit opened in [from, to). */
export type IntegrityScope = { transactionId: string } | { from: Date; to: Date };

export async function verifyEvidenceIntegrity(
  scope: IntegrityScope,
  opts: { actor: Parameters<typeof need>[0]; storage: Pick<Storage, 'exists' | 'get'>; tx?: Executor },
): Promise<IntegritySummary> {
  need(opts.actor, 'weighbridge.integrity');
  const tx = opts.tx ?? (db as unknown as Executor);
  const where = 'transactionId' in scope
    ? sql`t.id = ${scope.transactionId}::uuid`
    : sql`t.opened_at >= ${scope.from.toISOString()}::timestamptz AND t.opened_at < ${scope.to.toISOString()}::timestamptz`;
  const refs = await rows<EvidenceRef>(tx, sql`
    SELECT t.id AS "transactionId", t.report_no AS "reportNo", p.pass_no AS "passNo", i.slot,
      i.evidence_id AS "evidenceId", e.storage_key AS "storageKey", e.sha256
    FROM weighbridge_transactions t
    JOIN weighbridge_passes p ON p.transaction_id = t.id
    JOIN weighbridge_pass_images i ON i.pass_id = p.id
    LEFT JOIN evidence_images e ON e.id = i.evidence_id
    WHERE i.evidence_id IS NOT NULL AND ${where}
    ORDER BY t.report_no, p.pass_no, i.slot`);
  return checkEvidence(refs, opts.storage);
}
