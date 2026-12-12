import { canonicalJson, sha256Hex } from '@/lib/hash';

export const GENESIS_HASH = '0'.repeat(64);
const FIELDS = ['id', 'at', 'actorUserId', 'actorLabel', 'action', 'entityType', 'entityId', 'summary', 'before', 'after', 'reason', 'ip', 'clientMutationId'] as const;
export type AuditRecord = { id: string } & Partial<Record<Exclude<(typeof FIELDS)[number], 'id'>, unknown>>;
export type ChainedRecord = AuditRecord & { prevHash: string; rowHash: string };

export const hashRecord = (record: AuditRecord, prevHash: string) =>
  sha256Hex(canonicalJson([prevHash, ...FIELDS.map((f) => record[f] ?? null)]));

/** Returns the id of the first altered or out-of-chain record, or null if intact. */
export async function findBrokenRecord(rows: ChainedRecord[], prev = GENESIS_HASH): Promise<string | null> {
  for (const row of rows) {
    if (row.prevHash !== prev || (await hashRecord(row, prev)) !== row.rowHash) return row.id;
    prev = row.rowHash;
  }
  return null;
}
