import { add, cmp, dec, sub, toDb } from '@/lib/decimal';
import { QUANTITY_PATTERN, quantityError } from '@/modules/inventory/lib/screen-logic';
import { planBundles, type BundleSpec } from './maths';
import type { Flow } from './trace-graph';
import { BatchError, type BatchStatus } from './types';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const statusTone = (status: BatchStatus): Tone =>
  ({ draft: 'neutral', in_production: 'info', awaiting_qc: 'warning', on_hold: 'warning', released: 'success', partially_dispatched: 'info', dispatched: 'success', rejected: 'danger' } as const)[status];

/** Route patterns that exist in the running app. Add '/weighbridge/reports/[id]' when the weighbridge screens ship, so the trace links to them. */
export const EXISTING_ROUTES: readonly string[] = ['/batches/[id]', '/inventory/counts/[id]', '/weighbridge/transactions/[id]'];

/** Statuses in which the batch page offers issue / output / correction. Mirrors the engine's ISSUE / OUTPUT / CORRECTABLE lists. */
export const canIssueIn = (s: BatchStatus) => s === 'draft' || s === 'in_production';
export const canOutputIn = (s: BatchStatus) => s === 'in_production';
export const canCorrectIn = (s: BatchStatus) => s === 'draft' || s === 'in_production' || s === 'awaiting_qc' || s === 'on_hold';

// ---------- issue to production ----------
export interface LotView { id: string; lotNo: string; receivedAt: string; qtyRemaining: string; closed: boolean }

/** Oldest lot first (the engine's rule), lot number as tie-break. Closed or empty lots are left out. */
export function fifoOrder<T extends LotView>(lots: readonly T[]): T[] {
  return lots.filter((l) => !l.closed && cmp(l.qtyRemaining, '0') > 0)
    .sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : a.receivedAt > b.receivedAt ? 1 : a.lotNo < b.lotNo ? -1 : a.lotNo > b.lotNo ? 1 : 0));
}
export interface FifoResult { picks: { lotId: string; quantity: string }[]; covered: string; shortage: string }
/** What oldest-first would take for `quantity`; `shortage` is what the open lots cannot cover. */
export function fifoPlan(lots: readonly LotView[], quantity: string): FifoResult {
  let left = QUANTITY_PATTERN.test(quantity.trim()) ? dec(quantity.trim()) : dec('0');
  const picks: FifoResult['picks'] = [];
  for (const lot of fifoOrder(lots)) {
    if (left.lte(0)) break;
    const take = left.lt(lot.qtyRemaining) ? left : dec(lot.qtyRemaining);
    picks.push({ lotId: lot.id, quantity: toDb(take) });
    left = left.minus(take);
  }
  const requested = QUANTITY_PATTERN.test(quantity.trim()) ? quantity.trim() : '0';
  return { picks, covered: toDb(sub(requested, left)), shortage: toDb(left.lt(0) ? '0' : left) };
}

export interface IssueLineForm { key: string; itemId: string; quantity: string; unit: string; manual: boolean; picks: { lotId: string; quantity: string }[] }
export const emptyIssueLine = (key: string): IssueLineForm => ({ key, itemId: '', quantity: '', unit: '', manual: false, picks: [] });
export const picksSum = (picks: readonly { quantity: string }[]) => toDb(picks.reduce((s, p) => (QUANTITY_PATTERN.test(p.quantity.trim()) ? s.plus(p.quantity.trim()) : s), dec('0')));

/** Field error codes (message key `bat.fieldErrors.<code>` or the shared inventory ones) per line index. */
export function issueErrors(lines: readonly IssueLineForm[], lots: Record<string, readonly LotView[]>): Record<string, string>[] {
  return lines.map((line) => {
    const e: Record<string, string> = {};
    if (!line.itemId) e.itemId = 'item_required';
    const q = quantityError(line.quantity);
    if (q) e.quantity = q;
    if (line.manual && !q) {
      if (line.picks.length === 0) e.picks = 'picks_required';
      else if (cmp(picksSum(line.picks), line.quantity.trim()) !== 0) e.picks = 'picks_mismatch';
      else {
        const byId = new Map((lots[line.itemId] ?? []).map((l) => [l.id, l]));
        if (line.picks.some((p) => !byId.has(p.lotId) || cmp(p.quantity, byId.get(p.lotId)!.qtyRemaining) > 0)) e.picks = 'pick_exceeds_lot';
      }
    }
    return e;
  });
}

export function issuePayload(lines: readonly IssueLineForm[], baseUnits: Record<string, string>) {
  return {
    lines: lines.map((l) => ({
      itemId: l.itemId,
      quantity: l.quantity.trim(),
      ...(l.unit && l.unit !== baseUnits[l.itemId] ? { unit: l.unit } : {}),
      ...(l.manual ? { lotPicks: l.picks.filter((p) => p.quantity.trim() !== '').map((p) => ({ lotId: p.lotId, quantity: p.quantity.trim() })) } : {}),
    })),
  };
}

// ---------- record output ----------
export interface OutputForm {
  quantity: string; unit: string; pieces: string; mode: 'none' | 'generate' | 'manual';
  count: string; piecesPerBundle: string; lengthM: string;
  manual: { key: string; pieces: string; weightKg: string; lengthM: string }[];
  completeBatch: boolean; notes: string;
}
export const emptyOutputForm = (): OutputForm => ({ quantity: '', unit: 'kg', pieces: '', mode: 'generate', count: '', piecesPerBundle: '', lengthM: '', manual: [{ key: 'b1', pieces: '', weightKg: '', lengthM: '' }], completeBatch: true, notes: '' });

const LENGTH = /^\d{1,4}(\.\d{1,3})?$/;
const WHOLE = /^\d{1,7}$/;
export const wholeNumber = (v: string): number | null => (WHOLE.test(v.trim()) ? Number(v.trim()) : null);

/** Bundle plan from the form, or null when the mode is 'none'. Values are not validated here; see `outputErrors`. */
export function bundlePlanOf(form: OutputForm) {
  if (form.mode === 'generate') return { mode: 'generate' as const, count: wholeNumber(form.count) ?? 0, piecesPerBundle: wholeNumber(form.piecesPerBundle) ?? 0, ...(form.lengthM.trim() ? { lengthM: form.lengthM.trim() } : {}) };
  if (form.mode === 'manual') return { mode: 'manual' as const, bundles: form.manual.map((b) => ({ pieces: wholeNumber(b.pieces) ?? 0, ...(b.weightKg.trim() ? { weightKg: b.weightKg.trim() } : {}), ...(b.lengthM.trim() ? { lengthM: b.lengthM.trim() } : {}) })) };
  return null;
}

/** The bundles the server will create (same code as the engine), or an error code to show. */
export function bundlePreview(form: OutputForm, totalKg: string): { bundles: BundleSpec[] } | { error: string; params?: Record<string, unknown> } | null {
  const plan = bundlePlanOf(form);
  const pieces = wholeNumber(form.pieces);
  if (!plan || pieces === null || pieces < 1 || quantityError(form.quantity)) return null;
  try {
    return { bundles: planBundles(plan, { pieces, weightKg: totalKg }, null) };
  } catch (error) {
    if (error instanceof BatchError) return { error: error.code, params: error.params };
    throw error;
  }
}

export function outputErrors(form: OutputForm): Record<string, string> {
  const e: Record<string, string> = {};
  const q = quantityError(form.quantity);
  if (q) e.quantity = q;
  const pieces = wholeNumber(form.pieces);
  if (pieces === null || pieces < 1) e.pieces = 'pieces_invalid';
  if (form.mode === 'generate') {
    const c = wholeNumber(form.count); const p = wholeNumber(form.piecesPerBundle);
    if (c === null || c < 1 || c > 500) e.count = 'count_invalid';
    if (p === null || p < 1) e.piecesPerBundle = 'pieces_invalid';
    if (form.lengthM.trim() && !LENGTH.test(form.lengthM.trim())) e.lengthM = 'length_invalid';
  }
  if (form.mode === 'manual') {
    if (form.manual.length === 0 || form.manual.length > 500 || form.manual.some((b) => (wholeNumber(b.pieces) ?? 0) < 1)) e.manual = 'manual_invalid';
    else if (form.manual.some((b) => (b.weightKg.trim() && !QUANTITY_PATTERN.test(b.weightKg.trim())) || (b.lengthM.trim() && !LENGTH.test(b.lengthM.trim())))) e.manual = 'manual_invalid';
    else {
      const withW = form.manual.filter((b) => b.weightKg.trim()).length;
      if (withW !== 0 && withW !== form.manual.length) e.manual = 'weights_all_or_none';
    }
  }
  return e;
}

export function outputPayload(form: OutputForm) {
  const plan = bundlePlanOf(form);
  return {
    quantity: form.quantity.trim(), unit: form.unit || 'kg', pieces: wholeNumber(form.pieces) ?? 0,
    ...(plan ? { bundles: plan } : {}), completeBatch: form.completeBatch, ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
  };
}
export const bundlesTotals = (bundles: readonly BundleSpec[]) => ({ pieces: bundles.reduce((s, b) => s + b.pieces, 0), weightKg: toDb(bundles.reduce((s, b) => add(s, b.weightKg), dec('0'))) });

// ---------- traceability flow (SVG) ----------
export const FLOW = { nodeW: 168, nodeH: 56, gapX: 56, gapY: 16, pad: 12 } as const;
export interface FlowBox { id: string; x: number; y: number; w: number; h: number }
export interface FlowEdgePath { from: string; to: string; d: string; qty?: string; mx: number; my: number }
/** Pixel positions for `buildBatchFlow` output: one column per stage, rows stacked, edges as smooth curves from right edge to left edge. */
export function flowLayout(flow: Flow, rtl = false): { boxes: FlowBox[]; edges: FlowEdgePath[]; width: number; height: number } {
  const { nodeW: w, nodeH: h, gapX, gapY, pad } = FLOW;
  const width = pad * 2 + Math.max(1, flow.columns) * w + Math.max(0, flow.columns - 1) * gapX;
  const height = pad * 2 + Math.max(1, flow.rows) * h + Math.max(0, flow.rows - 1) * gapY;
  const boxes = flow.nodes.map((n) => {
    const col = rtl ? flow.columns - 1 - n.column : n.column;
    return { id: n.id, x: pad + col * (w + gapX), y: pad + n.row * (h + gapY), w, h };
  });
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const edges: FlowEdgePath[] = [];
  for (const e of flow.edges) {
    const a = byId.get(e.from); const b = byId.get(e.to);
    if (!a || !b) continue;
    const forward = rtl ? a.x > b.x : a.x < b.x;
    const x1 = forward ? (rtl ? a.x : a.x + a.w) : a.x + a.w / 2; const x2 = forward ? (rtl ? b.x + b.w : b.x) : b.x + b.w / 2;
    const y1 = a.y + a.h / 2; const y2 = b.y + b.h / 2;
    const dx = Math.max(24, Math.abs(x2 - x1) / 2) * (forward ? (rtl ? -1 : 1) : 1);
    edges.push({ from: e.from, to: e.to, qty: e.qty, d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 });
  }
  return { boxes, edges, width, height };
}

/** Number typed or scanned into the trace box: strips whitespace and a leading scanner prefix is handled by the server (`parseLabelCode`). */
export const cleanScan = (raw: string) => raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
