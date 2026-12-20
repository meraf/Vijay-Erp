import Decimal from 'decimal.js';
import { judge, overallResult } from './evaluate';
import type { StatusTone } from '@/components/ui/StatusPill';
import { checkFormula, computeSample, isNumberText, toLimit, validateLimit } from './template';
import type { CertificateStatus } from './certificate';
import type { Comparison, FrozenParam, InspectionStatus, Overall, ValueResult, ValueType } from './types';

/** One sample of the entry grid: what the person typed, by parameter key. Computed keys are never typed. */
export interface GridSample { sampleNo: number; values: Record<string, string> }
export type CellState = 'empty' | 'invalid' | 'pass' | 'fail' | 'reported';

/** Rebuilds the grid from stored values (`InspectionDetail.values`), computed parameters left out. */
export function gridFromValues(params: readonly FrozenParam[], values: readonly { sampleNo: number; key: string; rawValue: string }[]): GridSample[] {
  const computed = new Set(params.filter((p) => p.valueType === 'computed').map((p) => p.key));
  const bySample = new Map<number, Record<string, string>>();
  for (const v of values) {
    if (computed.has(v.key)) continue;
    bySample.set(v.sampleNo, { ...(bySample.get(v.sampleNo) ?? {}), [v.key]: v.rawValue });
  }
  const list = [...bySample.entries()].sort((a, b) => a[0] - b[0]).map(([sampleNo, vals]) => ({ sampleNo, values: vals }));
  return list.length ? list : [{ sampleNo: 1, values: {} }];
}

/** Next free sample number (1..max) or null when the grid is full. */
export function nextSampleNo(samples: readonly GridSample[], max: number): number | null {
  const used = new Set(samples.map((s) => s.sampleNo));
  for (let n = 1; n <= max; n++) if (!used.has(n)) return n;
  return null;
}

/** Judges one typed value without throwing: blank, unreadable, or the verdict against the limit. */
export function cellState(p: FrozenParam, raw: string): CellState {
  const text = raw.trim();
  if (text === '') return 'empty';
  if (p.valueType === 'pass_fail' && !['pass', 'fail'].includes(text.toLowerCase())) return 'invalid';
  if (p.valueType !== 'text' && p.valueType !== 'pass_fail' && !isNumberText(text)) return 'invalid';
  return judge(text, toLimit(p));
}

export interface LiveSample { cells: Record<string, { raw: string; state: CellState }>; }
export interface LiveGrid { samples: Record<number, LiveSample>; overall: Overall; missing: number; invalid: number; failed: number }

/** Live view of the whole grid: computed fields filled in, every cell judged, and the overall result the server will reach. */
export function liveGrid(params: readonly FrozenParam[], samples: readonly GridSample[]): LiveGrid {
  const sorted = [...params].sort((a, b) => a.sort - b.sort);
  const out: Record<number, LiveSample> = {};
  let missing = 0, invalid = 0, failed = 0;
  const results: ValueResult[] = [];
  for (const s of samples) {
    const entered: Record<string, string> = {};
    for (const p of sorted) {
      if (p.valueType === 'computed') continue;
      const raw = (s.values[p.key] ?? '').trim();
      entered[p.key] = cellState(p, raw) === 'invalid' ? '' : p.valueType === 'pass_fail' ? raw.toLowerCase() : raw;
    }
    const full = computeSample(sorted, entered);
    const cells: LiveSample['cells'] = {};
    for (const p of sorted) {
      const typed = (s.values[p.key] ?? '').trim();
      const raw = p.valueType === 'computed' ? full[p.key] ?? '' : typed;
      const state = p.valueType === 'computed' ? (raw === '' ? 'empty' : cellState(p, raw)) : cellState(p, raw);
      cells[p.key] = { raw, state };
      if (state === 'invalid') invalid++;
      if (state === 'empty' && p.comparison !== 'reported_only') missing++;
      if (state === 'fail') failed++;
      if (state === 'pass' || state === 'fail' || state === 'reported') results.push(state);
    }
    out[s.sampleNo] = { cells };
  }
  const overall = invalid > 0 || missing > 0 || results.length === 0 ? 'pending' : overallResult(results);
  return { samples: out, overall, missing, invalid, failed };
}

/** Body of the save/create calls: typed values only, blanks and computed fields left out (the server computes and judges again). */
export function toPayloadSamples(params: readonly FrozenParam[], samples: readonly GridSample[]): { sampleNo: number; values: Record<string, string> }[] {
  const typed = new Set(params.filter((p) => p.valueType !== 'computed').map((p) => p.key));
  return samples
    .map((s) => ({ sampleNo: s.sampleNo, values: Object.fromEntries(Object.entries(s.values).filter(([k, v]) => typed.has(k) && v.trim() !== '').map(([k, v]) => [k, v.trim()])) }))
    .filter((s) => Object.keys(s.values).length > 0);
}

/** Blocks the submit button: nothing typed, unreadable values or missing values. Returns a `qc.fieldErrors` code. */
export function submitBlock(live: LiveGrid, sampleCount: number): string | null {
  if (sampleCount === 0) return 'no_samples';
  if (live.invalid > 0) return 'values_invalid';
  if (live.missing > 0) return 'values_incomplete';
  return null;
}

export const cellTone = (s: CellState): StatusTone => (s === 'pass' ? 'success' : s === 'fail' ? 'danger' : s === 'invalid' ? 'warning' : 'neutral');
export const overallTone = (o: Overall): StatusTone => (o === 'pass' ? 'success' : o === 'fail' ? 'danger' : 'neutral');
export const inspectionTone = (s: InspectionStatus): StatusTone => (s === 'approved' ? 'success' : s === 'rejected' ? 'danger' : s === 'submitted' ? 'warning' : 'info');
export const certificateTone = (s: CertificateStatus): StatusTone => (s === 'valid' ? 'success' : s === 'revoked' ? 'danger' : 'neutral');

/** Limit of a line as parts the screen formats with its own translations. */
export function limitParts(p: Pick<FrozenParam, 'comparison' | 'limitMin' | 'limitMax' | 'expectedText'>): { kind: Comparison; min: string | null; max: string | null; text: string | null } {
  return { kind: p.comparison, min: p.limitMin, max: p.limitMax, text: p.expectedText };
}

/** Hours held to days and hours; tone turns warning after `warn` hours and danger after `danger` hours. */
export function ageParts(hours: number): { days: number; hours: number } {
  const h = Math.max(0, Math.floor(hours));
  return { days: Math.floor(h / 24), hours: h % 24 };
}
export function ageTone(hours: number, warn = 24, danger = 72): StatusTone { return hours >= danger ? 'danger' : hours >= warn ? 'warning' : 'neutral'; }

/** True when the signed-in person entered the results and separation of duties is on: approval stays closed. */
export const blockedBySeparation = (enteredBy: string, userId: string | null, separationOfDuties: boolean): boolean => separationOfDuties && userId !== null && enteredBy === userId;

// ---------- template builder ----------
export interface LineDraft { key: string; parameterId: string; comparison: Comparison; limitMin: string; limitMax: string; expectedText: string }
export const defaultComparison = (t: ValueType): Comparison => (t === 'text' || t === 'pass_fail' ? 'equals' : t === 'computed' ? 'reported_only' : 'min');
export const comparisonsFor = (t: ValueType): Comparison[] => (t === 'text' || t === 'pass_fail' ? ['equals', 'reported_only'] : ['min', 'max', 'range', 'equals', 'reported_only']);
export const newLine = (key: string, p: Pick<FrozenParam, 'parameterId' | 'valueType'>): LineDraft => ({ key, parameterId: p.parameterId, comparison: defaultComparison(p.valueType), limitMin: '', limitMax: '', expectedText: p.valueType === 'pass_fail' ? 'pass' : '' });

/** Limit problem of one line as a `qc.fieldErrors` code, or null. Numbers use the shared rule of the server. */
export function lineError(valueType: ValueType, d: Pick<LineDraft, 'comparison' | 'limitMin' | 'limitMax' | 'expectedText'>): string | null {
  const code = validateLimit(valueType, { comparison: d.comparison, limitMin: d.limitMin.trim() || null, limitMax: d.limitMax.trim() || null, expectedText: d.expectedText.trim() || null });
  return code;
}

/** Template lines in the body shape of `POST /api/quality/templates` (limits that do not belong to the comparison are dropped). */
export function linesPayload(lines: readonly LineDraft[]) {
  return lines.map((l) => {
    const c = l.comparison;
    const min = c === 'min' || c === 'range' || c === 'equals' ? l.limitMin.trim() : '';
    const max = c === 'max' || c === 'range' ? l.limitMax.trim() : '';
    return { parameterId: l.parameterId, comparison: c, limitMin: min || null, limitMax: max || null, expectedText: l.expectedText.trim() || null };
  });
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** Live check of a computed parameter's formula against the keys it may use. */
export const formulaProblem = (formula: string, keys: readonly string[]): string | null => (formula.trim() ? checkFormula(formula.trim(), keys) : 'formula_required');

/** Key from an English name: lower-case letters, digits, underscore; starts with a letter. */
export function suggestKey(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[0-9_]+/, '').replace(/_+$/g, '').slice(0, 40);
  return base;
}
export const keyValid = (key: string) => /^[a-z][a-z0-9_]{0,39}$/.test(key);

// ---------- certificates ----------
export type BundleMode = 'all' | 'range' | 'ids';
/** Error code for the bundle selection of an issue or supersede dialog. */
export function selectionError(mode: BundleMode, v: { from: string; to: string; ids: readonly string[] }): string | null {
  if (mode === 'range') return v.from.trim() && v.to.trim() ? (v.from.trim() <= v.to.trim() ? null : 'range_order') : 'range_required';
  if (mode === 'ids') return v.ids.length > 0 ? null : 'bundles_required';
  return null;
}
export function selectionBody(mode: BundleMode, v: { from: string; to: string; ids: readonly string[] }): { range?: { from: string; to: string }; bundleIds?: string[] } {
  if (mode === 'range') return { range: { from: v.from.trim(), to: v.to.trim() } };
  if (mode === 'ids') return { bundleIds: [...v.ids] };
  return {};
}
export const reasonError = (reason: string): string | null => (reason.trim().length >= 3 ? null : 'reason_required');
export const decimalText = (v: string) => (isNumberText(v) ? new Decimal(v).toString() : v);
/** Short version tag shown next to a certificate number, e.g. `v2`. Kept out of JSX because visible strings must not be literals there. */
export const versionTag = (version: number): string => `v${version}`;
