import { cmp, dec, toDb } from '@/lib/decimal';
import { countVariance, varianceKind } from './count';
import type { StockRowLike } from './screen-types';

/** Pure helpers behind the inventory screens. No React, no network: everything here is unit tested. */

export const STOCK_TABS = ['all', 'raw_material', 'scrap', 'finished_product'] as const;
export type StockTab = (typeof STOCK_TABS)[number];
export const stockTabType = (tab: StockTab) => (tab === 'all' ? undefined : tab);

export type StockLevel = 'ok' | 'low' | 'out';
export const levelTone = (level: StockLevel): 'success' | 'warning' | 'danger' => (level === 'ok' ? 'success' : level === 'low' ? 'warning' : 'danger');

/** Mass can be shown in kg (base) or tonnes. Other dimensions are never converted. */
export type UnitView = 'base' | 'tonne';
export function showQuantity(qty: string, baseUnit: string, view: UnitView): { value: string; unit: string } {
  if (view === 'tonne' && baseUnit === 'kg') return { value: trimZeros(dec(qty).div(1000).toFixed(6)), unit: 't' };
  return { value: trimZeros(toDb(qty)), unit: baseUnit };
}
export function trimZeros(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}
/** Quantity text with a thousands grouping for the reader's locale. Digits stay Latin. */
export function groupDigits(value: string): string {
  const negative = value.startsWith('-');
  const [whole, frac] = (negative ? value.slice(1) : value).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

export const QUANTITY_PATTERN = /^\d{1,15}(\.\d{1,3})?$/;
/** Field error code for a typed quantity, or null when it is a positive number with at most 3 decimals. */
export function quantityError(value: string): 'quantity_required' | 'too_many_decimals' | 'quantity_invalid' | 'quantity_zero' | null {
  const v = value.trim();
  if (!v) return 'quantity_required';
  if (/^\d+\.\d{4,}$/.test(v)) return 'too_many_decimals';
  if (!QUANTITY_PATTERN.test(v)) return 'quantity_invalid';
  return dec(v).isZero() ? 'quantity_zero' : null;
}
/** Zero is allowed for a count (nothing found on the shelf). */
export const countedError = (value: string) => (value.trim() === '' ? null : QUANTITY_PATTERN.test(value.trim()) ? null : /^\d+\.\d{4,}$/.test(value.trim()) ? 'too_many_decimals' : 'quantity_invalid');

export interface ItemLite { id: string; type: string; baseUnit: string; allowedUnits: string[]; batchTracked: boolean }

/** Scrap is received through the weighbridge. Only a holder of the override permission may book it by hand. */
export const scrapNeedsOverride = (item: Pick<ItemLite, 'type'> | null, canOverride: boolean) => item?.type === 'scrap' && !canOverride;
export const scrapOverrideApplies = (item: Pick<ItemLite, 'type'> | null, canOverride: boolean) => item?.type === 'scrap' && canOverride;

const blank = (v: string) => (v.trim() === '' ? undefined : v.trim());

export interface ReceiveForm { itemId: string; quantity: string; unit: string; partyId: string; supplierLotNo: string; notes: string; attachments: string[]; overrideReason: string }
export const emptyReceiveForm = (): ReceiveForm => ({ itemId: '', quantity: '', unit: '', partyId: '', supplierLotNo: '', notes: '', attachments: [], overrideReason: '' });

export function receiveErrors(form: ReceiveForm, item: ItemLite | null, canOverride: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!form.itemId || !item) e.itemId = 'item_required';
  const q = quantityError(form.quantity);
  if (q) e.quantity = q;
  if (item && scrapOverrideApplies(item, canOverride) && form.overrideReason.trim().length < 3) e.overrideReason = 'override_reason_required';
  return e;
}
export function receivePayload(form: ReceiveForm, item: ItemLite) {
  return {
    kind: 'receipt' as const,
    itemId: form.itemId,
    quantity: form.quantity.trim(),
    unit: form.unit || item.baseUnit,
    partyId: form.partyId || undefined,
    supplierLotNo: blank(form.supplierLotNo),
    notes: blank(form.notes),
    attachments: form.attachments.length ? form.attachments : undefined,
    weighbridgeOverrideReason: item.type === 'scrap' ? blank(form.overrideReason) : undefined,
  };
}

export interface LotPickInput { lotId: string; quantity: string }
export interface DispatchForm { itemId: string; quantity: string; unit: string; partyId: string; vehicle: string; notes: string; picks: LotPickInput[]; useLots: boolean }
export const emptyDispatchForm = (): DispatchForm => ({ itemId: '', quantity: '', unit: '', partyId: '', vehicle: '', notes: '', picks: [], useLots: false });
export const MANUAL_DISPATCH = 'manual_dispatch';

export interface LotLite { id: string; batchId: string | null; qtyRemaining: string }
/** Sum of the picked quantities, ignoring empty entries. */
export const picksTotal = (picks: LotPickInput[]) => toDb(picks.reduce((s, p) => (QUANTITY_PATTERN.test(p.quantity) ? s.plus(p.quantity) : s), dec('0')));
/** Lots of one batch only: a movement carries one batch. Returns the shared batch id, or 'mixed'. */
export function pickBatch(picks: LotPickInput[], lots: LotLite[]): string | null | 'mixed' {
  const ids = new Set(picks.filter((p) => dec(p.quantity || '0').gt(0)).map((p) => lots.find((l) => l.id === p.lotId)?.batchId ?? null));
  if (ids.size > 1) return 'mixed';
  return ids.size === 1 ? [...ids][0] : null;
}
export function dispatchErrors(form: DispatchForm, item: ItemLite | null, lots: LotLite[]): Record<string, string> {
  const e: Record<string, string> = {};
  if (!form.itemId || !item) e.itemId = 'item_required';
  if (form.useLots) {
    const chosen = form.picks.filter((p) => p.quantity.trim() !== '');
    if (!chosen.length) e.picks = 'lot_pick_required';
    else if (chosen.some((p) => quantityError(p.quantity) !== null)) e.picks = 'quantity_invalid';
    else if (chosen.some((p) => { const lot = lots.find((l) => l.id === p.lotId); return !lot || cmp(p.quantity, lot.qtyRemaining) > 0; })) e.picks = 'lot_insufficient_pick';
    else if (pickBatch(chosen, lots) === 'mixed') e.picks = 'mixed_batches';
  } else {
    const q = quantityError(form.quantity);
    if (q) e.quantity = q;
  }
  return e;
}
export function dispatchPayload(form: DispatchForm, item: ItemLite, lots: LotLite[]) {
  const chosen = form.useLots ? form.picks.filter((p) => dec(p.quantity || '0').gt(0)).map((p) => ({ lotId: p.lotId, quantity: p.quantity.trim() })) : [];
  const batch = chosen.length ? pickBatch(chosen, lots) : null;
  return {
    kind: 'dispatch' as const,
    itemId: form.itemId,
    quantity: chosen.length ? picksTotal(chosen) : form.quantity.trim(),
    unit: chosen.length ? item.baseUnit : form.unit || item.baseUnit,
    partyId: form.partyId || undefined,
    lotPicks: chosen.length ? chosen : undefined,
    batchId: batch && batch !== 'mixed' ? batch : undefined,
    sourceType: blank(form.vehicle) ? MANUAL_DISPATCH : undefined,
    sourceId: blank(form.vehicle)?.toUpperCase().slice(0, 128),
    notes: blank(form.notes),
  };
}

export interface AdjustForm { itemId: string; direction: 'in' | 'out'; quantity: string; unit: string; reasonCodeId: string; notes: string }
export const emptyAdjustForm = (): AdjustForm => ({ itemId: '', direction: 'out', quantity: '', unit: '', reasonCodeId: '', notes: '' });
export function adjustErrors(form: AdjustForm, item: ItemLite | null): Record<string, string> {
  const e: Record<string, string> = {};
  if (!form.itemId || !item) e.itemId = 'item_required';
  const q = quantityError(form.quantity);
  if (q) e.quantity = q;
  if (!form.reasonCodeId) e.reasonCodeId = 'reason_required';
  if (form.notes.trim().length < 3) e.notes = 'note_required';
  return e;
}
export const adjustPayload = (form: AdjustForm, item: ItemLite) => ({
  kind: form.direction === 'in' ? ('adjustment_in' as const) : ('adjustment_out' as const),
  itemId: form.itemId,
  quantity: form.quantity.trim(),
  unit: form.unit || item.baseUnit,
  reasonCodeId: form.reasonCodeId,
  notes: form.notes.trim(),
});

/** Variance of one count line for display; null until both numbers exist (blind counts hide the snapshot). */
export function lineVariance(snapshot: string | null, counted: string | null) {
  if (snapshot === null || counted === null || counted === '') return null;
  const variance = countVariance(snapshot, counted);
  return { variance, kind: varianceKind(variance) };
}
export type CountFilter = 'all' | 'open' | 'differences';
export function filterCountLines<T extends { snapshotQty: string | null; countedQty: string | null; draft?: string }>(lines: T[], filter: CountFilter): T[] {
  if (filter === 'all') return lines;
  if (filter === 'open') return lines.filter((l) => (l.draft ?? l.countedQty ?? '') === '');
  return lines.filter((l) => { const v = lineVariance(l.snapshotQty, l.draft ?? l.countedQty); return v !== null && v.kind !== 'match'; });
}
/** Entries that differ from what the server holds, ready for the record route. */
export function changedEntries(lines: { id: string; countedQty: string | null }[], drafts: Record<string, string>) {
  const out: { lineId: string; countedQty: string }[] = [];
  for (const l of lines) {
    const d = drafts[l.id];
    if (d === undefined || d.trim() === '' || countedError(d) !== null) continue;
    if (l.countedQty !== null && cmp(l.countedQty, d.trim()) === 0) continue;
    out.push({ lineId: l.id, countedQty: d.trim() });
  }
  return out;
}

export const COUNT_STATUSES = ['draft', 'counting', 'review', 'approved', 'cancelled'] as const;
export const countTone = (status: string): 'neutral' | 'info' | 'warning' | 'success' | 'danger' =>
  status === 'draft' ? 'neutral' : status === 'counting' ? 'info' : status === 'review' ? 'warning' : status === 'approved' ? 'success' : 'danger';

/** A reversal is offered only for original movements that have not been reversed yet. */
export const canReverse = (m: { kind: string; reversalOf: string | null }, reversedBy: unknown) => m.kind !== 'reversal' && !m.reversalOf && !reversedBy;

export const SYSTEM_ROLE_KEYS = ['manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor'] as const;
/** Role keys to offer in the alert editor: the standard ones plus any custom key a rule already uses. */
export const roleChoices = (current: string[]) => [...SYSTEM_ROLE_KEYS, ...current.filter((k) => !(SYSTEM_ROLE_KEYS as readonly string[]).includes(k))];

export const sourceLabelKey = (sourceType: string | null) => (sourceType ? `source.${sourceType}` : null);
export const rowLevelClass = (row: Pick<StockRowLike, 'level'>) => (row.level === 'out' ? 'bg-danger/5' : row.level === 'low' ? 'bg-warning/5' : '');
