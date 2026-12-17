import { describe, expect, it } from 'vitest';
import { checkAllocations } from './lib/allocation';
import { WeighbridgeError } from './lib/constants';
import { evaluateNetFlags, evaluatePassFlags, flagKey, mergeResolutions, resolveFlags, unresolvedBlocking, type PassFlagInput } from './lib/flags';
import { deriveStep, STEP_NUMBER } from './lib/flow';
import { matchOpenTransaction, plateKey, type OnSiteEntry } from './lib/match';
import { formulaOf, netWeight } from './lib/net-weight';
import { closeSchema, imageSchema, openSchema, passSchema } from './lib/schema';
import { DEFAULT_WEIGHBRIDGE_SETTINGS, limitsValid, weighbridgeSettingsSchema } from './lib/settings';
import { checkRequiredSlots, purposesOrDefault, requiredSlots } from './lib/slots';
import { allowedActions, canCancel, canClose, checkPass } from './lib/status';
import { planStock, type StockPlanInput } from './lib/stock-plan';

const RULES = DEFAULT_WEIGHBRIDGE_SETTINGS.blockClose;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('net weight', () => {
  it('buying: gross at arrival (loaded) minus tare at departure (empty)', () => {
    expect(netWeight('buy', { arrivalKg: '18500', departureKg: '7250.5' })).toEqual({ grossKg: '18500.000', tareKg: '7250.500', netKg: '11249.500' });
  });
  it('selling: gross at departure (loaded) minus tare at arrival (empty)', () => {
    expect(netWeight('sell', { arrivalKg: '9000.25', departureKg: '12500.75' })).toEqual({ grossKg: '12500.750', tareKg: '9000.250', netKg: '3500.500' });
  });
  it('is exact with decimals where floats are not', () => {
    expect(netWeight('buy', { arrivalKg: '0.3', departureKg: '0.1' }).netKg).toBe('0.200');
    expect(netWeight('buy', { arrivalKg: '10000.001', departureKg: '9999.999' }).netKg).toBe('0.002');
    expect(netWeight('sell', { arrivalKg: '1234567.891', departureKg: '7654321.109' }).netKg).toBe('6419753.218');
  });
  it('returns zero and negative nets so they can be flagged', () => {
    expect(netWeight('buy', { arrivalKg: '5000', departureKg: '5000' }).netKg).toBe('0.000');
    expect(netWeight('buy', { arrivalKg: '5000', departureKg: '5000.5' }).netKg).toBe('-0.500');
    expect(netWeight('sell', { arrivalKg: '12000', departureKg: '9000' }).netKg).toBe('-3000.000');
  });
  it('says which weighing is gross and which is tare', () => {
    expect(formulaOf('buy', { arrivalKg: '2', departureKg: '1' })).toMatchObject({ grossFrom: 'arrival', tareFrom: 'departure' });
    expect(formulaOf('sell', { arrivalKg: '1', departureKg: '2' })).toMatchObject({ grossFrom: 'departure', tareFrom: 'arrival' });
  });
});

describe('status machine', () => {
  it('allows arrival on open and departure on arrival_done only', () => {
    expect(checkPass('open', 'arrival')).toEqual({ ok: true, next: 'arrival_done' });
    expect(checkPass('arrival_done', 'departure')).toEqual({ ok: true, next: 'departure_done' });
  });
  it('refuses the second weighing first, repeats and anything after the end', () => {
    expect(checkPass('open', 'departure')).toEqual({ ok: false, code: 'arrival_required' });
    expect(checkPass('arrival_done', 'arrival')).toEqual({ ok: false, code: 'pass_exists' });
    expect(checkPass('departure_done', 'departure')).toEqual({ ok: false, code: 'pass_exists' });
    expect(checkPass('closed', 'arrival')).toEqual({ ok: false, code: 'transaction_final' });
    expect(checkPass('cancelled', 'departure')).toEqual({ ok: false, code: 'transaction_final' });
  });
  it('closes only after the departure and cancels anything not final', () => {
    expect(['open', 'arrival_done', 'departure_done', 'closed', 'cancelled'].map((s) => canClose(s as never))).toEqual([false, false, true, false, false]);
    expect(['open', 'arrival_done', 'departure_done', 'closed', 'cancelled'].map((s) => canCancel(s as never))).toEqual([true, true, true, false, false]);
    expect(allowedActions('closed')).toEqual([]);
    expect(allowedActions('departure_done')).toContain('close');
    expect(allowedActions('open')).not.toContain('close');
  });
});

describe('plate pairing', () => {
  const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 8, n));
  const list: OnSiteEntry[] = [
    { id: 'a', reportNo: 'WB-1', plateFront: 'MH12AB1234', plateRear: null, openedAt: at(5) },
    { id: 'b', reportNo: 'WB-2', plateFront: 'GJ05CC3333', plateRear: 'GJ05CC3333', openedAt: at(1) },
    { id: 'c', reportNo: 'WB-3', plateFront: null, plateRear: 'KA01AA1111', openedAt: at(9) },
  ];
  it('normalises before comparing', () => {
    expect(plateKey(' mh-12 ab.1234 ')).toBe('MH12AB1234');
    expect(matchOpenTransaction('mh 12 ab 1234', list, 0.15)).toMatchObject({ kind: 'exact', match: { id: 'a' } });
  });
  it('tries the rear plate too', () => {
    expect(matchOpenTransaction('KA01AA1111', list, 0.15).match?.id).toBe('c');
  });
  it('accepts a single close match within the threshold', () => {
    const r = matchOpenTransaction('GJ05CC3383', list, 0.15);
    expect(r.kind).toBe('close');
    expect(r.match?.id).toBe('b');
  });
  it('declares a tie ambiguous and offers the candidates', () => {
    const twins: OnSiteEntry[] = [
      { id: 'x', reportNo: 'WB-7', plateFront: 'AB12CD1230', plateRear: null, openedAt: at(1) },
      { id: 'y', reportNo: 'WB-8', plateFront: 'AB12CD1239', plateRear: null, openedAt: at(2) },
    ];
    const r = matchOpenTransaction('AB12CD1235', twins, 0.15);
    expect(r.kind).toBe('ambiguous');
    expect(r.match).toBeNull();
    expect(r.candidates.map((c) => c.id).sort()).toEqual(['x', 'y']);
  });
  it('falls back to the pick-list, oldest first, when nothing matches or no plate was read', () => {
    for (const plate of ['ZZ99ZZ9999', '', null, undefined]) {
      const r = matchOpenTransaction(plate, list, 0.15);
      expect(r.kind).toBe('none');
      expect(r.picklist.map((p) => p.id)).toEqual(['b', 'a', 'c']);
    }
    expect(matchOpenTransaction('MH12AB1234', [], 0.15).kind).toBe('none');
  });
  it('a stricter threshold refuses what a looser one accepts', () => {
    expect(matchOpenTransaction('GJ05CC3383', list, 0.05).kind).toBe('none');
    expect(matchOpenTransaction('GJ05CC3383', list, 0.3).kind).toBe('close');
  });
});

describe('flags', () => {
  const base: PassFlagInput = {
    kind: 'arrival', weightKg: '15000', weightSource: 'ocr', plateFront: 'MH12AB1234', plateRear: 'MH12AB1234', arrivalPlates: null, missingSlots: [],
    limits: { min: '100', max: '150000' }, plateThreshold: 0.15, rules: RULES,
  };
  const codes = (i: Partial<PassFlagInput>) => evaluatePassFlags({ ...base, ...i }).map((f) => f.code);
  it('raises nothing for a clean pass', () => expect(codes({})).toEqual([]));
  it('flags front and rear plates that disagree, and blocks', () => {
    const [f] = evaluatePassFlags({ ...base, plateRear: 'TN09XX9999' });
    expect(f).toMatchObject({ code: 'plates_disagree', blocking: true });
    expect(codes({ plateRear: 'MH12AB1238' })).toEqual([]);
    expect(codes({ plateRear: null })).toEqual([]);
  });
  it('flags an implausible weight at both ends of the range', () => {
    expect(codes({ weightKg: '99.5' })).toEqual(['weight_implausible']);
    expect(codes({ weightKg: '150000.001' })).toEqual(['weight_implausible']);
    expect(codes({ weightKg: '150000' })).toEqual([]);
  });
  it('flags a departure plate that is not the arrival plate', () => {
    const arrivalPlates = { front: 'MH12AB1234', rear: null };
    expect(codes({ kind: 'departure', arrivalPlates, plateFront: 'GJ05CC3333', plateRear: null })).toEqual(['plate_changed']);
    expect(codes({ kind: 'departure', arrivalPlates, plateFront: 'MH12AB1234', plateRear: null })).toEqual([]);
    expect(codes({ kind: 'departure', arrivalPlates, plateFront: null, plateRear: null })).toEqual([]);
  });
  it('treats manual and corrected weights as information, not blocks', () => {
    const f = evaluatePassFlags({ ...base, weightSource: 'manual', manualReason: ' dirty display ' });
    expect(f).toMatchObject([{ code: 'manual_weight', blocking: false, params: { reason: 'dirty display' } }]);
    expect(evaluatePassFlags({ ...base, weightSource: 'ocr_corrected' })[0]).toMatchObject({ code: 'weight_corrected', blocking: false });
  });
  it('lets the administrator decide what blocks', () => {
    expect(evaluatePassFlags({ ...base, missingSlots: ['fourth'] })[0]).toMatchObject({ code: 'missing_image', blocking: false });
    expect(evaluatePassFlags({ ...base, missingSlots: ['fourth'], rules: { ...RULES, missingImage: true } })[0]!.blocking).toBe(true);
    expect(evaluatePassFlags({ ...base, plateRear: 'TN09XX9999', rules: { ...RULES, plateDisagree: false } })[0]!.blocking).toBe(false);
  });
  it('flags zero and negative net, in both directions', () => {
    expect(evaluateNetFlags('buy', '5000', '5000', RULES)).toMatchObject([{ code: 'net_zero', blocking: true }]);
    expect(evaluateNetFlags('buy', '5000', '6000', RULES)).toMatchObject([{ code: 'gross_below_tare', blocking: true }]);
    expect(evaluateNetFlags('sell', '9000', '12000', RULES)).toEqual([]);
    expect(evaluateNetFlags('sell', '12000', '9000', RULES)).toMatchObject([{ code: 'gross_below_tare' }]);
    expect(evaluateNetFlags('buy', '5000', '5000', { ...RULES, netNotPositive: false })[0]!.blocking).toBe(false);
  });
  it('keeps an override only for the same finding', () => {
    const [stored] = evaluatePassFlags({ ...base, weightKg: '99' });
    const resolution = { byUserId: null, byLabel: 'Sup', at: '2026-01-01T00:00:00Z', reason: 'ok' };
    const resolved = resolveFlags([stored!], resolution).flags;
    expect(unresolvedBlocking(resolved)).toEqual([]);
    expect(mergeResolutions(evaluatePassFlags({ ...base, weightKg: '99' }), resolved)[0]!.resolved).toEqual(resolution);
    expect(mergeResolutions(evaluatePassFlags({ ...base, weightKg: '98' }), resolved)[0]!.resolved).toBeNull();
    expect(flagKey(stored!)).not.toBe(flagKey({ code: 'weight_implausible', params: { weightKg: '98' } }));
  });
  it('refuses to override a gross below the tare and can limit by code', () => {
    const resolution = { byUserId: null, byLabel: 'Sup', at: 'x', reason: 'ok' };
    const flags = [...evaluateNetFlags('buy', '1', '2', RULES), ...evaluatePassFlags({ ...base, weightKg: '99' })];
    const r = resolveFlags(flags, resolution);
    expect(r.refused).toEqual(['gross_below_tare']);
    expect(r.resolvedCodes).toEqual(['weight_implausible']);
    expect(resolveFlags(flags, resolution, ['plates_disagree']).resolvedCodes).toEqual([]);
  });
});

describe('allocation tolerance', () => {
  const line = (w: string, b: string | null = 'b1') => ({ batchId: b, itemId: 'i', weightKg: w });
  it('accepts a split that adds up within the tolerance', () => {
    expect(checkAllocations('7000', [line('4000'), line('3000', 'b2')], '0')).toEqual({ ok: true, sumKg: '7000.000', diffKg: '0.000' });
    expect(checkAllocations('7000', [line('4000'), line('2995', 'b2')], '5')).toMatchObject({ ok: true, diffKg: '-5.000' });
    expect(checkAllocations('7000', [line('7005')], '5')).toMatchObject({ ok: true });
  });
  it('refuses beyond the tolerance and says by how much', () => {
    expect(checkAllocations('7000', [line('6994.999')], '5')).toEqual({ ok: false, code: 'allocation_mismatch', params: { netKg: '7000.000', sumKg: '6994.999', diffKg: '-5.001', toleranceKg: '5.000' } });
  });
  it('refuses empty, duplicate and non-positive lines', () => {
    expect(checkAllocations('10', [], '5')).toMatchObject({ code: 'allocation_invalid', params: { reason: 'empty' } });
    expect(checkAllocations('10', [line('5'), line('5')], '5')).toMatchObject({ params: { reason: 'duplicate' } });
    expect(checkAllocations('10', [line('0')], '5')).toMatchObject({ params: { reason: 'weight' } });
  });
});

describe('required pictures', () => {
  const purposes = purposesOrDefault({});
  const minimum = { requireAllSlots: false, requireMinimumSlots: true };
  const st = (slot: 'front' | 'rear' | 'middle' | 'fourth', hasImage: boolean, missingReason: string | null = null) => ({ slot, hasImage, missingReason });
  it('needs the scale display and one plate camera by default; all four when asked; nothing when off', () => {
    expect(requiredSlots(minimum, purposes)).toEqual({ all: ['fourth'], plateAnyOf: ['front', 'rear'] });
    expect(requiredSlots({ requireAllSlots: true, requireMinimumSlots: true }, purposes).all).toHaveLength(4);
    expect(requiredSlots({ requireAllSlots: false, requireMinimumSlots: false }, purposes)).toEqual({ all: [], plateAnyOf: [] });
  });
  it('follows the purpose assigned to each camera at the station', () => {
    expect(requiredSlots(minimum, purposesOrDefault({ middle: 'scale_display', fourth: 'overall' })).all).toEqual(['middle']);
  });
  it('accepts one plate picture, and a reason for what could not be taken', () => {
    expect(checkRequiredSlots([st('front', true), st('fourth', true)], minimum, purposes)).toEqual({ unaccounted: [], missing: [] });
    expect(checkRequiredSlots([st('rear', true), st('fourth', false, 'Cable cut')], minimum, purposes)).toEqual({ unaccounted: [], missing: ['fourth'] });
  });
  it('rejects a required picture with neither image nor reason', () => {
    expect(checkRequiredSlots([st('front', true)], minimum, purposes).unaccounted).toEqual(['fourth']);
    expect(checkRequiredSlots([st('fourth', true)], minimum, purposes).unaccounted).toEqual(['front', 'rear']);
    expect(checkRequiredSlots([st('fourth', true), st('front', false, 'Lens dirty')], minimum, purposes)).toEqual({ unaccounted: [], missing: ['front'] });
    expect(checkRequiredSlots([st('fourth', true), st('front', false, '  ')], minimum, purposes).unaccounted).toEqual(['front', 'rear']);
  });
});

describe('stock plan (what the close posts)', () => {
  const base: StockPlanInput = { transactionId: 't1', reportNo: 'WB-2026-000007', type: 'buy', itemId: 'scrap', itemType: 'scrap', batchTracked: false, partyId: 'p1', netKg: '11249.500', allocations: [] };
  it('buy: one receipt of the net weight whose lot is numbered like the report', () => {
    const plan = planStock(base);
    expect(plan.kind).toBe('receipt');
    expect(plan.lines).toEqual([{ kind: 'receipt', itemId: 'scrap', quantity: '11249.500', unit: 'kg', batchId: null, partyId: 'p1', sourceType: 'weighbridge_transaction', sourceId: 't1', lotNo: 'WB-2026-000007', supplierLotNo: 'WB-2026-000007', notes: 'WB-2026-000007' }]);
  });
  it('sell scrap or raw material: one dispatch of the net weight', () => {
    const plan = planStock({ ...base, type: 'sell' });
    expect(plan.kind).toBe('dispatch');
    expect(plan.lines).toHaveLength(1);
    expect(plan.lines[0]).toMatchObject({ kind: 'dispatch', quantity: '11249.500', batchId: null, lotNo: null });
  });
  it('sell finished product: one dispatch per batch allocation, using the allocated weights', () => {
    const plan = planStock({ ...base, type: 'sell', itemId: 'tmt', itemType: 'finished_product', batchTracked: true, netKg: '6990', allocations: [{ batchId: 'b1', itemId: 'tmt', weightKg: '4000' }, { batchId: 'b2', itemId: 'tmt', weightKg: '2993' }] });
    expect(plan.lines.map((l) => [l.batchId, l.quantity])).toEqual([['b1', '4000'], ['b2', '2993']]);
  });
  it('sell finished product: batch-tracked products need their allocation, others do not', () => {
    const sell = { ...base, type: 'sell' as const, itemType: 'finished_product' };
    expect(() => planStock({ ...sell, batchTracked: true })).toThrowError(WeighbridgeError);
    expect(planStock({ ...sell, batchTracked: false }).lines).toHaveLength(1);
  });
  it('refuses a material that does not belong to the direction, and allocations on plain stock', () => {
    expect(() => planStock({ ...base, itemType: 'finished_product' })).toThrowError(/item_not_allowed/);
    expect(() => planStock({ ...base, type: 'sell', itemType: 'consumable' })).toThrowError(/item_not_allowed/);
    expect(() => planStock({ ...base, allocations: [{ batchId: 'b', itemId: 'scrap', weightKg: '1' }] })).toThrowError(/allocation_not_allowed/);
  });
  it('a net of zero posts nothing', () => {
    expect(planStock({ ...base, netKg: '0.000' }).lines).toEqual([]);
  });
});

describe('console steps', () => {
  const v = (verification: 'pending' | 'verified' | 'overridden') => ({ verification });
  it('walks start -> arrival -> verify -> loading -> departure -> verify -> review -> closed', () => {
    expect(deriveStep({ status: null, arrival: null, departure: null })).toBe('start');
    expect(deriveStep({ status: 'open', arrival: null, departure: null })).toBe('arrival');
    expect(deriveStep({ status: 'arrival_done', arrival: v('pending'), departure: null })).toBe('verify_arrival');
    expect(deriveStep({ status: 'arrival_done', arrival: v('verified'), departure: null })).toBe('loading');
    expect(deriveStep({ status: 'arrival_done', arrival: v('verified'), departure: null, departureRequested: true })).toBe('departure');
    expect(deriveStep({ status: 'departure_done', arrival: v('verified'), departure: v('pending') })).toBe('verify_departure');
    expect(deriveStep({ status: 'departure_done', arrival: v('verified'), departure: v('overridden') })).toBe('review');
    expect(deriveStep({ status: 'closed', arrival: v('verified'), departure: v('verified') })).toBe('closed');
    expect(deriveStep({ status: 'cancelled', arrival: null, departure: null })).toBe('cancelled');
  });
  it('never goes backwards on the stepper', () => {
    const order = ['start', 'arrival', 'verify_arrival', 'loading', 'departure', 'verify_departure', 'review'] as const;
    const numbers = order.map((s) => STEP_NUMBER[s]);
    expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
  });
});

describe('input validation', () => {
  const ok = { transactionId: id(1), kind: 'arrival', weightKg: '18500.5', weightSource: 'ocr', scaleReadingId: id(2) };
  it('accepts kilograms with up to three decimals and nothing else', () => {
    expect(passSchema.safeParse(ok).success).toBe(true);
    for (const bad of ['0', '-5', '18,500', '1.2345', 'abc', '', '1e3']) expect(passSchema.safeParse({ ...ok, weightKg: bad }).success).toBe(false);
  });
  it('every picture needs its image or the reason it is missing', () => {
    expect(imageSchema.safeParse({ slot: 'front', evidenceId: id(3) }).success).toBe(true);
    expect(imageSchema.safeParse({ slot: 'front', missingReason: 'Camera offline' }).success).toBe(true);
    expect(imageSchema.safeParse({ slot: 'front' }).success).toBe(false);
    expect(imageSchema.safeParse({ slot: 'side', missingReason: 'x' }).success).toBe(false);
  });
  it('rejects more than four pictures and unknown directions', () => {
    const images = ['front', 'rear', 'middle', 'fourth', 'front'].map((slot) => ({ slot, missingReason: 'r' }));
    expect(passSchema.safeParse({ ...ok, images }).success).toBe(false);
    expect(openSchema.safeParse({ type: 'swap', partyId: id(1), itemId: id(2) }).success).toBe(false);
    expect(closeSchema.safeParse({ transactionId: id(1), allocations: [{ weightKg: '5' }] }).success).toBe(true);
  });
});

describe('settings', () => {
  it('defaults are valid and require the minimum pictures from the proposal', () => {
    expect(weighbridgeSettingsSchema.safeParse(DEFAULT_WEIGHBRIDGE_SETTINGS).success).toBe(true);
    expect(DEFAULT_WEIGHBRIDGE_SETTINGS).toMatchObject({ requireMinimumSlots: true, requireAllSlots: false, allowManualWeight: true });
  });
  it('limits must leave a usable range', () => {
    expect(limitsValid({ minWeightKg: '100', maxWeightKg: '150000' })).toBe(true);
    expect(limitsValid({ minWeightKg: '500', maxWeightKg: '500' })).toBe(false);
    expect(weighbridgeSettingsSchema.safeParse({ ...DEFAULT_WEIGHBRIDGE_SETTINGS, plateThreshold: 0.8 }).success).toBe(false);
  });
});
