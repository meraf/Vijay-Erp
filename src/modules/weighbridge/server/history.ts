import { getStorage } from '@/adapters/storage';
import { db } from '@/db/client';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { IntegrityQuery } from '../lib/print';
import { WeighbridgeError } from '../lib/constants';
import type { Actor } from './common';
import { verifyEvidenceIntegrity } from './integrity';
import { listTransactions, type TransactionSort } from './transactions';

const shared = () => db as unknown as Executor;

/** Every print, download or open recorded by the print dialog or the archive. */
export async function countPrints(tx: Executor, entityType: string, entityId: string): Promise<number> {
  const found = await one<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM audit_log
    WHERE action = 'print.document' AND entity_type = ${entityType} AND entity_id = ${entityId}`);
  return Number(found?.n ?? 0);
}

export interface ArchivedDocument { id: string; entityId: string; locale: string; version: number; createdAt: string }

export async function listHistory(
  filters: { q?: string; type?: 'buy' | 'sell'; from?: string; to?: string },
  opts: { limit: number; offset: number; sort: TransactionSort; direction: 'asc' | 'desc'; timeZone?: string; tx?: Executor },
) {
  const tx = opts.tx ?? shared();
  const found = await listTransactions({ ...filters, status: 'closed' }, opts);
  if (!found.rows.length) return { rows: [], total: found.total };
  const ids = sql.join(found.rows.map((r) => sql`${r.id}`), sql`, `);
  const prints = await rows<{ entityId: string; n: string }>(tx, sql`SELECT entity_id AS "entityId", count(*)::text AS n FROM audit_log
    WHERE action = 'print.document' AND entity_type = 'weighbridge_transaction' AND entity_id IN (${ids}) GROUP BY entity_id`);
  const documents = await rows<ArchivedDocument>(tx, sql`SELECT id, entity_id AS "entityId", locale, version, created_at AS "createdAt" FROM generated_documents
    WHERE kind = 'weighbridge_report' AND entity_type = 'weighbridge_transaction' AND entity_id IN (${ids}) ORDER BY locale, version`);
  return {
    total: found.total,
    rows: found.rows.map((r) => ({
      ...r,
      prints: Number(prints.find((p) => p.entityId === r.id)?.n ?? 0),
      documents: documents.filter((d) => d.entityId === r.id),
    })),
  };
}

/** Resolves the screen's scope and re-hashes every stored picture in it. */
export async function runIntegrity(query: IntegrityQuery, opts: { actor: Actor; timeZone: string; tx?: Executor }) {
  const tx = opts.tx ?? shared();
  const base = { actor: opts.actor, storage: getStorage(), tx };
  if (query.kind === 'range') {
    const bounds = (await one<{ a: string; b: string }>(tx, sql`SELECT (${query.from}::date)::timestamp AT TIME ZONE ${opts.timeZone} AS a,
      (${query.to}::date + 1)::timestamp AT TIME ZONE ${opts.timeZone} AS b`))!;
    const summary = await verifyEvidenceIntegrity({ from: new Date(bounds.a), to: new Date(bounds.b) }, base);
    return { summary, scopeId: `range_${query.from}_${query.to}`, label: `${query.from} - ${query.to}` };
  }
  const where = query.kind === 'id' ? sql`id = ${query.id}::uuid` : sql`upper(report_no) = upper(${query.report})`;
  const visit = await one<{ id: string; reportNo: string }>(tx, sql`SELECT id, report_no AS "reportNo" FROM weighbridge_transactions WHERE ${where}`);
  if (!visit) throw new WeighbridgeError('transaction_not_found', {}, 404);
  const summary = await verifyEvidenceIntegrity({ transactionId: visit.id }, base);
  return { summary, scopeId: `visit_${visit.id}`, label: visit.reportNo };
}
