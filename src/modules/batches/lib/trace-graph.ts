import { add, toDb } from '@/lib/decimal';
import { localizedName } from '@/modules/masterdata/lib/names';
import { resolveSourceLink } from './source-links';
import type { BatchTrace, LotTrace, PartyRef, SourceRef, TraceDispatch, TraceLot } from './trace-types';

const SOURCES = ['weighbridge_transaction', 'production_batch', 'stock_count', 'manual', 'manual_dispatch'];
/** Label for where a lot came from. The type is free text on a stock movement, so an unknown one reads "other". */
export const sourceMessageKey = (type: string) => `trace.sources.${SOURCES.includes(type) ? type : 'other'}`;

export type TraceNodeKind = 'batch' | 'group' | 'lot' | 'receipt' | 'supplier' | 'source' | 'dispatch' | 'customer' | 'consumption';
export interface TraceNode {
  id: string;
  kind: TraceNodeKind;
  /** Message key of the caption, e.g. 'trace.nodes.lot'. */
  labelKey: string;
  title: string;
  subtitle?: string;
  qty?: { value: string; unit: string };
  href?: string | null;
  reversed?: boolean;
  children: TraceNode[];
}
export interface TraceOptions { locale: string; existingRoutes?: readonly string[] }

const party = (p: PartyRef, locale: string) => localizedName(p, locale) || p.code;
const sourceNode = (source: SourceRef, id: string, o: TraceOptions): TraceNode => ({
  id, kind: 'source', labelKey: sourceMessageKey(source.type), title: source.id, href: resolveSourceLink(source.type, source.id, o.existingRoutes), children: [],
});

function lotNode(lot: TraceLot, o: TraceOptions, withReceipt = true): TraceNode {
  const children: TraceNode[] = [];
  if (withReceipt && lot.receiptNumber) children.push({ id: `receipt:${lot.id}`, kind: 'receipt', labelKey: 'trace.nodes.receipt', title: lot.receiptNumber, children: [] });
  if (lot.supplier) children.push({ id: `party:${lot.supplier.id}:${lot.id}`, kind: 'supplier', labelKey: 'trace.nodes.supplier', title: party(lot.supplier, o.locale), children: [] });
  if (lot.source) children.push(sourceNode(lot.source, `source:${lot.id}`, o));
  return {
    id: `lot:${lot.id}`, kind: 'lot', labelKey: 'trace.nodes.lot', title: lot.lotNo,
    subtitle: [localizedName({ names: lot.itemNames }, o.locale) || lot.itemCode, lot.supplierLotNo].filter(Boolean).join(' · '), children,
  };
}

function dispatchNode(d: TraceDispatch, unit: string, o: TraceOptions): TraceNode {
  const children: TraceNode[] = [];
  if (d.party) children.push({ id: `customer:${d.party.id}:${d.movementId}`, kind: 'customer', labelKey: 'trace.nodes.customer', title: party(d.party, o.locale), children: [] });
  if (d.source) children.push(sourceNode(d.source, `dsource:${d.movementId}`, o));
  return { id: `dispatch:${d.movementId}`, kind: 'dispatch', labelKey: 'trace.nodes.dispatch', title: d.number, qty: { value: d.qtyBase, unit }, reversed: d.reversed, children };
}

/** Expandable tree for a batch: backward (what went in) and forward (what was shipped). */
export function buildBatchTree(trace: BatchTrace, o: TraceOptions): TraceNode {
  const backward: TraceNode = {
    id: 'group:backward', kind: 'group', labelKey: 'trace.groups.backward', title: '',
    children: trace.backward.map((u) => ({
      id: `use:${u.consumptionId}`, kind: 'consumption', labelKey: 'trace.nodes.consumption', title: u.lot.lotNo,
      qty: { value: u.qtyBase, unit: u.lot.baseUnit }, reversed: u.reversed, children: [lotNode(u.lot, o)],
    })),
  };
  const forward: TraceNode = {
    id: 'group:forward', kind: 'group', labelKey: 'trace.groups.forward', title: '',
    children: trace.forward.map((d) => dispatchNode(d, trace.baseUnit, o)),
  };
  return {
    id: `batch:${trace.batch.id}`, kind: 'batch', labelKey: 'trace.nodes.batch', title: trace.batch.batchNo,
    subtitle: [localizedName({ names: trace.batch.productNames }, o.locale) || trace.batch.productCode, trace.batch.heatNumber].filter(Boolean).join(' · '),
    children: [backward, forward],
  };
}

/** Tree for raw lots (or the lots of one weighbridge report): which batches used them and where those batches went. */
export function buildLotTree(trace: LotTrace, o: TraceOptions): TraceNode[] {
  return trace.lots.map((entry) => {
    const node = lotNode(entry.lot, o);
    for (const use of entry.usedBy) {
      node.children.push({
        id: `batch:${use.batch.id}:${use.consumptionId}`, kind: 'batch', labelKey: 'trace.nodes.batch', title: use.batch.batchNo,
        subtitle: localizedName({ names: use.batch.productNames }, o.locale) || use.batch.productCode,
        qty: { value: use.qtyBase, unit: entry.lot.baseUnit }, reversed: use.reversed,
        children: use.dispatches.map((d) => dispatchNode(d, entry.lot.baseUnit, o)),
      });
    }
    for (const d of entry.directDispatches) node.children.push(dispatchNode(d, entry.lot.baseUnit, o));
    return node;
  });
}

export interface FlowNode { id: string; kind: TraceNodeKind; labelKey: string; title: string; href?: string | null; column: number; row: number }
export interface FlowEdge { from: string; to: string; qty?: string }
export interface Flow { nodes: FlowNode[]; edges: FlowEdge[]; columns: number; rows: number }

/**
 * Left-to-right flow of a batch: supplier or weighbridge report -> lot -> batch -> dispatch -> customer.
 * Reversed entries are left out of the picture (they stay in the tree, marked). A node shared by several paths appears once.
 */
export function buildBatchFlow(trace: BatchTrace, o: TraceOptions): Flow {
  const nodes = new Map<string, FlowNode>();
  const edges = new Map<string, FlowEdge>();
  const rows = [0, 0, 0, 0, 0];
  const place = (id: string, kind: TraceNodeKind, labelKey: string, title: string, column: number, href?: string | null) => {
    if (!nodes.has(id)) nodes.set(id, { id, kind, labelKey, title, href, column, row: rows[column]!++ });
    return id;
  };
  const link = (from: string, to: string, qty?: string) => {
    const key = `${from}>${to}`;
    const seen = edges.get(key);
    edges.set(key, { from, to, qty: seen?.qty && qty ? toDb(add(seen.qty, qty)) : qty ?? seen?.qty });
  };
  const batchId = place(`batch:${trace.batch.id}`, 'batch', 'trace.nodes.batch', trace.batch.batchNo, 2);
  for (const use of trace.backward.filter((u) => !u.reversed)) {
    const lotId = place(`lot:${use.lot.id}`, 'lot', 'trace.nodes.lot', use.lot.lotNo, 1);
    if (use.lot.supplier) link(place(`party:${use.lot.supplier.id}`, 'supplier', 'trace.nodes.supplier', party(use.lot.supplier, o.locale), 0), lotId);
    if (use.lot.source) {
      const href = resolveSourceLink(use.lot.source.type, use.lot.source.id, o.existingRoutes);
      link(place(`source:${use.lot.source.type}:${use.lot.source.id}`, 'source', sourceMessageKey(use.lot.source.type), use.lot.source.id, 0, href), lotId);
    }
    link(lotId, batchId, use.qtyBase);
  }
  for (const d of trace.forward.filter((x) => !x.reversed)) {
    const id = place(`dispatch:${d.movementId}`, 'dispatch', 'trace.nodes.dispatch', d.number, 3, d.source ? resolveSourceLink(d.source.type, d.source.id, o.existingRoutes) : null);
    link(batchId, id, d.qtyBase);
    if (d.party) link(id, place(`customer:${d.party.id}`, 'customer', 'trace.nodes.customer', party(d.party, o.locale), 4));
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()], columns: 5, rows: Math.max(1, ...rows) };
}
