import { describe, expect, it } from 'vitest';
import { EXAMPLE_PARAMS } from './example-template';
import { ageParts, ageTone, blockedBySeparation, cellState, certificateTone, comparisonsFor, gridFromValues, inspectionTone, lineError, linesPayload, liveGrid, moveItem, newLine, nextSampleNo, selectionBody, selectionError, submitBlock, suggestKey, toPayloadSamples } from './screen-logic';
import type { FrozenParam } from './types';

const frozen: FrozenParam[] = EXAMPLE_PARAMS.map((p, i) => ({ parameterId: `00000000-0000-4000-8000-00000000000${i}`, key: p.key, names: p.names, group: p.group, valueType: p.valueType, unit: p.unit, decimals: p.decimals, formula: p.formula, comparison: p.comparison, limitMin: p.limitMin, limitMax: p.limitMax, expectedText: p.expectedText, sort: i }));
const byKey = (k: string) => frozen.find((p) => p.key === k)!;

describe('cellState', () => {
  it('judges against the limit and flags unreadable text', () => {
    expect(cellState(byKey('c'), '')).toBe('empty');
    expect(cellState(byKey('c'), '0.20')).toBe('pass');
    expect(cellState(byKey('c'), '0.25')).toBe('fail');
    expect(cellState(byKey('c'), '0,2')).toBe('invalid');
    expect(cellState(byKey('reh'), '500')).toBe('pass');
    expect(cellState(byKey('rm'), '600')).toBe('reported');
  });
});

describe('liveGrid', () => {
  const typed = { c: '0.20', p: '0.04', s: '0.04', ce: '0.4', reh: '540', rm: '620', agt: '9', bend: 'pass', mass_per_metre: '1.58' };
  it('fills computed fields and stays pending until nothing is missing', () => {
    const partial = liveGrid(frozen, [{ sampleNo: 1, values: { reh: '500', rm: '600' } }]);
    expect(partial.samples[1]!.cells.rm_reh!.raw).toBe('1.20');
    expect(partial.samples[1]!.cells.rm_reh!.state).toBe('pass');
    expect(partial.overall).toBe('pending');
    expect(partial.missing).toBeGreaterThan(0);
  });
  it('passes when every limited value is typed and in range, fails on one bad value', () => {
    const ok = liveGrid(frozen, [{ sampleNo: 1, values: typed }]);
    expect(ok.missing).toBe(0);
    expect(ok.overall).toBe('pass');
    const bad = liveGrid(frozen, [{ sampleNo: 1, values: { ...typed, c: '0.30' } }]);
    expect(bad.overall).toBe('fail');
    expect(bad.failed).toBe(1);
  });
  it('counts unreadable values and blocks the submit', () => {
    const live = liveGrid(frozen, [{ sampleNo: 1, values: { ...typed, c: 'abc' } }]);
    expect(live.invalid).toBe(1);
    expect(live.overall).toBe('pending');
    expect(submitBlock(live, 1)).toBe('values_invalid');
    expect(submitBlock(liveGrid(frozen, [{ sampleNo: 1, values: {} }]), 1)).toBe('values_incomplete');
    expect(submitBlock(live, 0)).toBe('no_samples');
    expect(submitBlock(liveGrid(frozen, [{ sampleNo: 1, values: typed }]), 1)).toBeNull();
  });
});

describe('payload and grid', () => {
  it('sends typed values only and rebuilds the grid without computed keys', () => {
    expect(toPayloadSamples(frozen, [{ sampleNo: 1, values: { c: ' 0.2 ', rm_reh: '1', p: '' } }, { sampleNo: 2, values: {} }])).toEqual([{ sampleNo: 1, values: { c: '0.2' } }]);
    const grid = gridFromValues(frozen, [{ sampleNo: 2, key: 'c', rawValue: '0.2' }, { sampleNo: 2, key: 'rm_reh', rawValue: '1.2' }, { sampleNo: 1, key: 'c', rawValue: '0.1' }]);
    expect(grid.map((s) => s.sampleNo)).toEqual([1, 2]);
    expect(grid[1]!.values).toEqual({ c: '0.2' });
    expect(gridFromValues(frozen, [])).toEqual([{ sampleNo: 1, values: {} }]);
  });
  it('finds the next free sample number', () => {
    expect(nextSampleNo([{ sampleNo: 1, values: {} }, { sampleNo: 3, values: {} }], 3)).toBe(2);
    expect(nextSampleNo([{ sampleNo: 1, values: {} }], 1)).toBeNull();
  });
});

describe('tones and ageing', () => {
  it('maps statuses', () => {
    expect(inspectionTone('approved')).toBe('success');
    expect(inspectionTone('submitted')).toBe('warning');
    expect(certificateTone('revoked')).toBe('danger');
    expect(certificateTone('superseded')).toBe('neutral');
  });
  it('splits hours and picks a tone', () => {
    expect(ageParts(53)).toEqual({ days: 2, hours: 5 });
    expect(ageParts(-4)).toEqual({ days: 0, hours: 0 });
    expect([ageTone(3), ageTone(30), ageTone(80)]).toEqual(['neutral', 'warning', 'danger']);
  });
  it('closes approval for the person who entered the results only when the setting is on', () => {
    expect(blockedBySeparation('u1', 'u1', true)).toBe(true);
    expect(blockedBySeparation('u1', 'u1', false)).toBe(false);
    expect(blockedBySeparation('u1', 'u2', true)).toBe(false);
  });
});

describe('template builder', () => {
  it('offers comparisons by value type and validates limits', () => {
    expect(comparisonsFor('text')).toEqual(['equals', 'reported_only']);
    expect(comparisonsFor('numeric')).toContain('range');
    const line = { ...newLine('a', { parameterId: 'x', valueType: 'numeric' }), comparison: 'range' as const };
    expect(lineError('numeric', line)).toBe('limit_missing');
    expect(lineError('numeric', { ...line, limitMin: '5', limitMax: '2' })).toBe('limit_range_invalid');
    expect(lineError('numeric', { ...line, limitMin: '2', limitMax: '5' })).toBeNull();
    expect(lineError('pass_fail', newLine('b', { parameterId: 'y', valueType: 'pass_fail' }))).toBeNull();
  });
  it('drops limits that do not belong to the comparison', () => {
    const l = { ...newLine('a', { parameterId: 'x', valueType: 'numeric' }), comparison: 'max' as const, limitMin: '1', limitMax: '2' };
    expect(linesPayload([l])).toEqual([{ parameterId: 'x', comparison: 'max', limitMin: null, limitMax: '2', expectedText: null }]);
  });
  it('moves lines and suggests keys', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2], 0, 5)).toEqual([1, 2]);
    expect(suggestKey('Carbon (C) %')).toBe('carbon_c');
    expect(suggestKey('9 mm')).toBe('mm');
  });
});

describe('certificate selection', () => {
  it('validates the bundle selection and builds the body', () => {
    const v = { from: 'B-001', to: 'B-010', ids: [] as string[] };
    expect(selectionError('all', v)).toBeNull();
    expect(selectionError('range', { ...v, from: '' })).toBe('range_required');
    expect(selectionError('range', { ...v, from: 'B-020' })).toBe('range_order');
    expect(selectionError('ids', v)).toBe('bundles_required');
    expect(selectionBody('range', v)).toEqual({ range: { from: 'B-001', to: 'B-010' } });
    expect(selectionBody('ids', { ...v, ids: ['a'] })).toEqual({ bundleIds: ['a'] });
    expect(selectionBody('all', v)).toEqual({});
  });
});
