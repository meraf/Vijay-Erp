import { describe, expect, it } from 'vitest';
import { adjustErrors, adjustPayload, canReverse, changedEntries, countedError, dispatchErrors, dispatchPayload, emptyAdjustForm, emptyDispatchForm, emptyReceiveForm, filterCountLines, groupDigits, levelTone, lineVariance, pickBatch, picksTotal, quantityError, receiveErrors, receivePayload, roleChoices, scrapNeedsOverride, showQuantity, stockTabType, type ItemLite } from './screen-logic';

const ID = '0192f000-0000-7000-8000-000000000001';
const LOT_A = '0192f000-0000-7000-8000-0000000000a1';
const LOT_B = '0192f000-0000-7000-8000-0000000000b1';
const BATCH_1 = '0192f000-0000-7000-8000-0000000000c1';
const BATCH_2 = '0192f000-0000-7000-8000-0000000000c2';
const steel: ItemLite = { id: ID, type: 'raw_material', baseUnit: 'kg', allowedUnits: ['kg', 't'], batchTracked: false };
const scrap: ItemLite = { ...steel, type: 'scrap' };

describe('quantities', () => {
  it('validates typed quantities', () => {
    expect(quantityError('')).toBe('quantity_required');
    expect(quantityError('0')).toBe('quantity_zero');
    expect(quantityError('0.000')).toBe('quantity_zero');
    expect(quantityError('1.2345')).toBe('too_many_decimals');
    expect(quantityError('-3')).toBe('quantity_invalid');
    expect(quantityError('abc')).toBe('quantity_invalid');
    expect(quantityError('12.5')).toBeNull();
    expect(quantityError('1000')).toBeNull();
  });
  it('allows zero in a count', () => {
    expect(countedError('0')).toBeNull();
    expect(countedError('')).toBeNull();
    expect(countedError('2.5555')).toBe('too_many_decimals');
    expect(countedError('x')).toBe('quantity_invalid');
  });
  it('shows tonnes without floats', () => {
    expect(showQuantity('12500.000', 'kg', 'tonne')).toEqual({ value: '12.5', unit: 't' });
    expect(showQuantity('12500.000', 'kg', 'base')).toEqual({ value: '12500', unit: 'kg' });
    expect(showQuantity('42.000', 'pcs', 'tonne')).toEqual({ value: '42', unit: 'pcs' });
    expect(showQuantity('0.100', 'kg', 'tonne')).toEqual({ value: '0.0001', unit: 't' });
  });
  it('groups digits', () => {
    expect(groupDigits('1234567.5')).toBe('1,234,567.5');
    expect(groupDigits('-1000')).toBe('-1,000');
    expect(groupDigits('12')).toBe('12');
  });
});

describe('stock overview helpers', () => {
  it('maps tabs and levels', () => {
    expect(stockTabType('all')).toBeUndefined();
    expect(stockTabType('scrap')).toBe('scrap');
    expect(levelTone('ok')).toBe('success');
    expect(levelTone('low')).toBe('warning');
    expect(levelTone('out')).toBe('danger');
  });
});

describe('receive form', () => {
  it('needs an item and a quantity', () => {
    expect(receiveErrors(emptyReceiveForm(), null, false)).toEqual({ itemId: 'item_required', quantity: 'quantity_required' });
  });
  it('blocks scrap for people without the override right, and demands a reason with it', () => {
    expect(scrapNeedsOverride(scrap, false)).toBe(true);
    expect(scrapNeedsOverride(scrap, true)).toBe(false);
    expect(scrapNeedsOverride(steel, false)).toBe(false);
    const form = { ...emptyReceiveForm(), itemId: ID, quantity: '5' };
    expect(receiveErrors(form, scrap, true).overrideReason).toBe('override_reason_required');
    expect(receiveErrors({ ...form, overrideReason: 'Weighbridge down' }, scrap, true)).toEqual({});
  });
  it('builds a payload without empty fields', () => {
    const p = receivePayload({ ...emptyReceiveForm(), itemId: ID, quantity: ' 5.5 ', partyId: '', supplierLotNo: ' L-7 ', overrideReason: 'ignored' }, steel);
    expect(p).toMatchObject({ kind: 'receipt', itemId: ID, quantity: '5.5', unit: 'kg', supplierLotNo: 'L-7' });
    expect(p.partyId).toBeUndefined();
    expect(p.notes).toBeUndefined();
    expect(p.attachments).toBeUndefined();
    expect(p.weighbridgeOverrideReason).toBeUndefined();
    expect(receivePayload({ ...emptyReceiveForm(), itemId: ID, quantity: '5', overrideReason: 'Gate offline' }, scrap).weighbridgeOverrideReason).toBe('Gate offline');
  });
});

describe('dispatch form', () => {
  const lots = [
    { id: LOT_A, batchId: BATCH_1, qtyRemaining: '100.000' },
    { id: LOT_B, batchId: BATCH_2, qtyRemaining: '50.000' },
  ];
  it('validates a plain quantity', () => {
    expect(dispatchErrors({ ...emptyDispatchForm(), itemId: ID }, steel, [])).toEqual({ quantity: 'quantity_required' });
    expect(dispatchErrors({ ...emptyDispatchForm(), itemId: ID, quantity: '3' }, steel, [])).toEqual({});
  });
  it('validates lot picks', () => {
    const base = { ...emptyDispatchForm(), itemId: ID, useLots: true };
    expect(dispatchErrors(base, steel, lots).picks).toBe('lot_pick_required');
    expect(dispatchErrors({ ...base, picks: [{ lotId: LOT_A, quantity: '120' }] }, steel, lots).picks).toBe('lot_insufficient_pick');
    expect(dispatchErrors({ ...base, picks: [{ lotId: LOT_A, quantity: '10' }, { lotId: LOT_B, quantity: '5' }] }, steel, lots).picks).toBe('mixed_batches');
    expect(dispatchErrors({ ...base, picks: [{ lotId: LOT_A, quantity: '10' }] }, steel, lots)).toEqual({});
  });
  it('sums picks and finds the shared batch', () => {
    expect(picksTotal([{ lotId: LOT_A, quantity: '10.5' }, { lotId: LOT_B, quantity: '' }, { lotId: LOT_B, quantity: '4.25' }])).toBe('14.750');
    expect(pickBatch([{ lotId: LOT_A, quantity: '1' }], lots)).toBe(BATCH_1);
    expect(pickBatch([{ lotId: LOT_A, quantity: '1' }, { lotId: LOT_B, quantity: '1' }], lots)).toBe('mixed');
    expect(pickBatch([], lots)).toBeNull();
  });
  it('builds the payload: picks win over the typed quantity, the vehicle goes in the source', () => {
    const p = dispatchPayload({ ...emptyDispatchForm(), itemId: ID, quantity: '999', useLots: true, vehicle: ' ab 12 cd ', picks: [{ lotId: LOT_A, quantity: '10' }, { lotId: LOT_A, quantity: '' }] }, steel, lots);
    expect(p).toMatchObject({ kind: 'dispatch', quantity: '10.000', unit: 'kg', batchId: BATCH_1, sourceType: 'manual_dispatch', sourceId: 'AB 12 CD' });
    expect(p.lotPicks).toEqual([{ lotId: LOT_A, quantity: '10' }]);
    const plain = dispatchPayload({ ...emptyDispatchForm(), itemId: ID, quantity: '3', unit: 't' }, steel, []);
    expect(plain).toMatchObject({ quantity: '3', unit: 't' });
    expect(plain.sourceType).toBeUndefined();
    expect(plain.lotPicks).toBeUndefined();
  });
});

describe('adjust form', () => {
  it('requires reason code and note', () => {
    expect(adjustErrors(emptyAdjustForm(), null)).toEqual({ itemId: 'item_required', quantity: 'quantity_required', reasonCodeId: 'reason_required', notes: 'note_required' });
    expect(adjustErrors({ ...emptyAdjustForm(), itemId: ID, quantity: '2', reasonCodeId: ID, notes: 'ok' }, steel).notes).toBe('note_required');
    expect(adjustErrors({ ...emptyAdjustForm(), itemId: ID, quantity: '2', reasonCodeId: ID, notes: 'Damaged in rain' }, steel)).toEqual({});
  });
  it('picks the kind from the direction', () => {
    const f = { ...emptyAdjustForm(), itemId: ID, quantity: '2', reasonCodeId: ID, notes: ' Rain ' };
    expect(adjustPayload(f, steel)).toMatchObject({ kind: 'adjustment_out', notes: 'Rain', unit: 'kg' });
    expect(adjustPayload({ ...f, direction: 'in' }, steel).kind).toBe('adjustment_in');
  });
});

describe('count entry', () => {
  const lines = [
    { id: 'a', snapshotQty: '10.000', countedQty: null },
    { id: 'b', snapshotQty: '10.000', countedQty: '10.000' },
    { id: 'c', snapshotQty: '5.000', countedQty: '4.000' },
  ];
  it('computes variance and hides it for blind counts', () => {
    expect(lineVariance('10.000', '12')).toEqual({ variance: '2.000', kind: 'over' });
    expect(lineVariance('10.000', '8.5')).toEqual({ variance: '-1.500', kind: 'short' });
    expect(lineVariance('10.000', '10')).toEqual({ variance: '0.000', kind: 'match' });
    expect(lineVariance(null, '10')).toBeNull();
    expect(lineVariance('10.000', null)).toBeNull();
    expect(lineVariance('10.000', '')).toBeNull();
  });
  it('filters lines', () => {
    expect(filterCountLines(lines, 'all')).toHaveLength(3);
    expect(filterCountLines(lines, 'open').map((l) => l.id)).toEqual(['a']);
    expect(filterCountLines(lines, 'differences').map((l) => l.id)).toEqual(['c']);
    expect(filterCountLines([{ ...lines[0], draft: '3' }], 'differences')).toHaveLength(1);
  });
  it('sends only changed, valid entries', () => {
    const entries = changedEntries(lines, { a: '9', b: '10', c: '4.0005', d: '1' });
    expect(entries).toEqual([{ lineId: 'a', countedQty: '9' }]);
    expect(changedEntries(lines, { a: '', c: '3' })).toEqual([{ lineId: 'c', countedQty: '3' }]);
  });
});

describe('misc', () => {
  it('offers reversal only for original, unreversed movements', () => {
    expect(canReverse({ kind: 'receipt', reversalOf: null }, null)).toBe(true);
    expect(canReverse({ kind: 'receipt', reversalOf: null }, { id: 'x' })).toBe(false);
    expect(canReverse({ kind: 'reversal', reversalOf: ID }, null)).toBe(false);
  });
  it('keeps custom roles in the alert editor', () => {
    expect(roleChoices(['store_keeper', 'night_guard'])).toContain('night_guard');
    expect(roleChoices([]).filter((k) => k === 'store_keeper')).toHaveLength(1);
  });
});
