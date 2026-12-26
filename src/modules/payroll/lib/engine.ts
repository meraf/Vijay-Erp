import Decimal from 'decimal.js';
import { dec } from '@/lib/decimal';
import { evaluateFormula } from '@/modules/quality/lib/expression';

export type ComponentKind = 'earning' | 'deduction' | 'employer_contribution' | 'advance_recovery';
export type MinuteKey = 'regular' | 'overtime' | 'night' | 'weekend' | 'holiday';
export interface PayComponent {
  key: string; kind: ComponentKind; sort: number;
  calc: 'basic' | 'hours' | 'per_day' | 'fixed' | 'percent_of' | 'slab' | 'formula';
  formula?: string;
  ref?: string; // hours: MinuteKey; percent_of/slab: component key or 'gross'
  rate?: string; // multiplier (hours), daily amount (per_day), percentage (percent_of)
  amount?: string; min?: string; max?: string;
  slabs?: { upTo: string | null; percent: string }[]; // progressive (marginal) bands
}
export interface PayInput {
  payType: 'hourly' | 'daily' | 'monthly'; baseRate: string;
  hoursPerDay: string; payableDays: string; periodDays: string;
  minutes: Record<MinuteKey, number>; components: PayComponent[];
  advanceBalance?: string; rounding: { mode: 'half_up' | 'up' | 'down'; places: number };
  adjustments?: PayAdjustment[];
}
/** A dated correction. Positive adds to the component, negative takes away. `key` 'other' is a plain earning. */
export interface PayAdjustment { id: string; key: string; amount: string; reason: string }
export interface PayStep { key: string; kind: ComponentKind; amount: string; base: string; factor: string; adjusts?: string; reason?: string }
export class PayrollError extends Error {
  constructor(public code: string, public params: Record<string, string> = {}) { super(code); }
}
const MODES = { half_up: Decimal.ROUND_HALF_UP, up: Decimal.ROUND_UP, down: Decimal.ROUND_DOWN };

export function computePay(i: PayInput) {
  if (dec(i.periodDays).lte(0) || dec(i.hoursPerDay).lte(0)) throw new PayrollError('invalid_period');
  const round = (d: Decimal) => d.toDecimalPlaces(i.rounding.places, MODES[i.rounding.mode]);
  const base = dec(i.baseRate);
  const hourly = i.payType === 'hourly' ? base
    : i.payType === 'daily' ? base.div(i.hoursPerDay)
    : base.div(dec(i.periodDays).times(i.hoursPerDay));
  const done = new Map<string, Decimal>();
  const steps: PayStep[] = [];
  let gross = dec('0'), deductions = dec('0'), employer = dec('0'), recovered = dec('0');
  const rank = { earning: 0, deduction: 1, employer_contribution: 2, advance_recovery: 3 };
  const ordered = [...i.components].sort((a, b) => rank[a.kind] - rank[b.kind] || a.sort - b.sort);
  const lookup = (ref = 'gross') => {
    if (ref === 'gross') return gross;
    const v = done.get(ref);
    if (!v) throw new PayrollError('unknown_reference', { ref });
    return v;
  };
  const add = (kind: ComponentKind, value: Decimal) => {
    if (kind === 'earning') gross = gross.plus(value);
    else if (kind === 'employer_contribution') employer = employer.plus(value);
    else {
      deductions = deductions.plus(value);
      if (kind === 'advance_recovery') recovered = recovered.plus(value);
    }
  };
  // A correction joins its component at once, so percentages and formulas see the corrected amount.
  const apply = (a: PayAdjustment, kind: ComponentKind) => {
    const value = round(dec(a.amount));
    done.set(a.key, (done.get(a.key) ?? dec('0')).plus(value));
    steps.push({ key: `adj:${a.id}`, kind, amount: value.toFixed(i.rounding.places), base: value.toString(), factor: '1', adjusts: a.key, reason: a.reason });
    add(kind, value);
  };
  const known = new Set(ordered.map((c) => c.key));
  // Corrections with no component of their own count as earnings, before any deduction is worked out.
  const loose = (i.adjustments ?? []).filter((a) => !known.has(a.key));
  let looseDone = false;
  const applyLoose = () => {
    if (looseDone) return;
    looseDone = true;
    for (const a of loose) apply(a, 'earning');
  };
  for (const c of ordered) {
    if (c.kind !== 'earning') applyLoose();
    let from = dec('0'), factor = dec(c.rate ?? '0'), value: Decimal;
    switch (c.calc) {
      case 'formula': {
        const vars: Record<string, string> = {};
        for (const [k, v] of done) vars[k] = v.toString();
        for (const [k, v] of Object.entries(i.minutes)) vars[`${k}_minutes`] = String(v);
        Object.assign(vars, { base: base.toString(), hourly: hourly.toString(), gross: gross.toString(), payable_days: i.payableDays, period_days: i.periodDays });
        try { value = evaluateFormula(c.formula ?? '', vars); } catch { throw new PayrollError('formula_invalid', { key: c.key }); }
        if (value.lt(0)) throw new PayrollError('formula_invalid', { key: c.key });
        from = gross; factor = dec('1');
        break;
      }
      case 'basic':
        from = base;
        factor = i.payType === 'monthly' ? dec(i.payableDays).div(i.periodDays)
          : i.payType === 'daily' ? dec(i.payableDays) : dec(String(i.minutes.regular)).div(60);
        // multiply before dividing so full-month proration stays exact
        value = i.payType === 'monthly' ? base.times(i.payableDays).div(i.periodDays) : base.times(factor);
        break;
      case 'hours': {
        const m = i.minutes[c.ref as MinuteKey];
        if (m === undefined) throw new PayrollError('unknown_reference', { ref: c.ref ?? '' });
        from = hourly;
        value = hourly.times(factor).times(m).div(60);
        break;
      }
      case 'per_day': from = dec(i.payableDays); value = from.times(factor); break;
      case 'fixed': value = dec(c.amount ?? '0'); from = value; factor = dec('1'); break;
      case 'percent_of': from = lookup(c.ref); value = from.times(factor).div(100); break;
      case 'slab': {
        from = lookup(c.ref);
        let floor = dec('0');
        value = dec('0');
        for (const s of c.slabs ?? []) {
          const top = s.upTo === null ? from : Decimal.min(from, dec(s.upTo));
          if (top.gt(floor)) value = value.plus(top.minus(floor).times(s.percent).div(100));
          if (s.upTo === null) break;
          floor = dec(s.upTo);
        }
        break;
      }
    }
    if (c.min) value = Decimal.max(value, dec(c.min));
    if (c.max) value = Decimal.min(value, dec(c.max));
    if (c.kind === 'advance_recovery') {
      value = Decimal.max(0, Decimal.min(value, dec(i.advanceBalance ?? '0').minus(recovered), gross.minus(deductions)));
    }
    value = round(value);
    done.set(c.key, value);
    steps.push({ key: c.key, kind: c.kind, amount: value.toFixed(i.rounding.places), base: from.toString(), factor: factor.toString() });
    add(c.kind, value);
    for (const a of i.adjustments ?? []) if (a.key === c.key && c.kind !== 'advance_recovery') apply(a, c.kind);
  }
  applyLoose();
  const net = gross.minus(deductions);
  if (net.lt(0) || gross.lt(0)) throw new PayrollError('negative_net');
  const f = (d: Decimal) => d.toFixed(i.rounding.places);
  return { gross: f(gross), deductions: f(deductions), net: f(net), employer: f(employer), recovered: f(recovered), steps };
}

/** Latest version whose effectiveFrom (YYYY-MM-DD) is on or before the date. */
export function pickEffective<T extends { effectiveFrom: string }>(versions: T[], date: string): T | null {
  return versions.filter((v) => v.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;
}

/** Unverified days block approval unless each one is excluded with a reason. Keys are `employeeId:date`. */
export function blockingDays(unverified: string[], exclusions: { key: string; reason: string }[]) {
  const ok = new Set(exclusions.filter((e) => e.reason.trim()).map((e) => e.key));
  return unverified.filter((k) => !ok.has(k));
}
