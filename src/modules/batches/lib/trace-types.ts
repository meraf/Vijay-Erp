import type { BatchStatus, Names } from './types';

export interface PartyRef { id: string; code: string; names: Names }
export interface SourceRef { type: string; id: string }
export interface TraceLot {
  id: string; lotNo: string; itemId: string; itemCode: string; itemNames: Names; baseUnit: string;
  supplierLotNo: string | null; receivedAt: Date; qtyReceived: string; receiptNumber: string | null;
  supplier: PartyRef | null; source: SourceRef | null;
}
export interface TraceUse { consumptionId: string; qtyBase: string; qtyKg: string | null; reversed: boolean; lot: TraceLot }
export interface TraceDispatch {
  movementId: string; number: string; occurredAt: Date; qtyBase: string; reversed: boolean;
  lotNo: string | null; party: PartyRef | null; source: SourceRef | null;
}
export interface TraceBatchRef { id: string; batchNo: string; status: BatchStatus; productCode: string; productNames: Names; heatNumber: string | null }
/** Backward: what went into the batch. Forward: what left it. */
export interface BatchTrace { batch: TraceBatchRef; baseUnit: string; backward: TraceUse[]; forward: TraceDispatch[] }
export interface LotUse { consumptionId: string; qtyBase: string; reversed: boolean; batch: TraceBatchRef; dispatches: TraceDispatch[] }
export interface LotTraceEntry { lot: TraceLot; usedBy: LotUse[]; directDispatches: TraceDispatch[] }
export interface LotTrace { lots: LotTraceEntry[] }
