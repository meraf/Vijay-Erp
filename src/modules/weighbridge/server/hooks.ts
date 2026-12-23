/**
 * Things that happen after a weighbridge visit is closed, in this order, inside the same database transaction as the close.
 *
 * Designed integration point. A hook is `{ key, run }`. If one throws, the whole close is rolled back, so nothing is half done.
 * Chapter 11 registers only the stock bookkeeping below. Chapter 12 adds report generation by appending its hook to `afterCloseHooks`
 * (edit this small file; do not change `closeTransaction`).
 */
import type { LedgerPorts } from '@/modules/inventory/server/ports';
import { sql, type Executor } from '@/modules/inventory/server/sql';
import type { Actor } from '@/modules/inventory/lib/types';
import type { TransactionType } from '../lib/constants';
import { addEvent } from './common';
import { storeReport } from './report-hook';

/** A stock movement the close posted (a subset of the ledger's `StockMovement`). */
export interface PostedLine { id: string; number: string; kind: string; itemId: string; batchId: string | null; lotId: string | null; qtyBase: string }
export interface AfterCloseContext {
  tx: Executor;
  transactionId: string;
  reportNo: string;
  type: TransactionType;
  netKg: string;
  movements: PostedLine[];
  actor: Actor;
  now: Date;
  ports: LedgerPorts;
}
export interface AfterCloseHook { key: string; run(ctx: AfterCloseContext): Promise<void> }

/** Links the visit to the movements (and lots) it created, so stock, lot and weighbridge report can be followed both ways. */
export const stockBookkeeping: AfterCloseHook = {
  key: 'stock_bookkeeping',
  async run({ tx, transactionId, movements, actor, now }) {
    for (const m of movements) {
      await tx.execute(sql`
        INSERT INTO weighbridge_stock_links (transaction_id, movement_id, kind, item_id, batch_id, lot_id, qty_base)
        VALUES (${transactionId}::uuid, ${m.id}::uuid, ${m.kind}, ${m.itemId}::uuid, ${m.batchId}::uuid, ${m.lotId}::uuid, ${m.qtyBase}::numeric)
        ON CONFLICT (transaction_id, movement_id) DO NOTHING`);
    }
    if (movements.length > 0) await addEvent(tx, transactionId, 'stock_posted', actor, now, { movements: movements.map((m) => m.number) });
  },
};

/** Runs after the stock links exist, so the stored report includes them. */
export const fullReport: AfterCloseHook = {
  key: 'full_report',
  async run({ tx, transactionId, actor }) {
    await storeReport(tx, transactionId, 'full', actor.userId);
  },
};

export const afterCloseHooks: AfterCloseHook[] = [stockBookkeeping, fullReport];
