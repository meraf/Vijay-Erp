import { describe, expect, it } from 'vitest';
import { bundlePlanOf, bundlePreview, bundlesTotals, canCorrectIn, canIssueIn, canOutputIn, cleanScan, emptyIssueLine, emptyOutputForm, fifoOrder, fifoPlan, flowLayout, issueErrors, issuePayload, outputErrors, outputPayload, picksSum, statusTone, type LotView } from './screen-logic';
import { BATCH_STATUSES } from './types';
import type { Flow } from './trace-graph';

const lot = (id: string, no: string, at: string, qty: string, closed = false): LotView => ({ id, lotNo: no, receivedAt: at, qtyRemaining: qty, closed });
const lots = [lot('c', 'L3', '2026-03-03T00:00:00Z', '50.000'), lot('a', 'L1', '2026-03-01T00:00:00Z', '10.500'), lot('b', 'L2', '2026-03-02T00:00:00Z', '20.000'), lot('x', 'L0', '2026-02-01T00:00:00Z', '5.000', true), lot('z', 'L9', '2026-01-01T00:00:00Z', '0.000')];

describe('status helpers', () => {
  it('has a tone for every status', () => { for (const s of BATCH_STATUSES) expect(statusTone(s)).toBeTruthy(); });
  it('mirrors the engine lists', () => {
    expect(BATCH_STATUSES.filter(canIssueIn)).toEqual(['draft', 'in_production']);
    expect(BATCH_STATUSES.filter(canOutputIn)).toEqual(['in_production']);
    expect(BATCH_STATUSES.filter(canCorrectIn)).toEqual(['draft', 'in_production', 'awaiting_qc', 'on_hold']);
  });
});

describe('fifo', () => {
  it('orders oldest first and drops closed or empty lots', () => expect(fifoOrder(lots).map((l) => l.id)).toEqual(['a', 'b', 'c']));
  it('splits a quantity over lots exactly', () => {
    const r = fifoPlan(lots, '25.250');
    expect(r.picks).toEqual([{ lotId: 'a', quantity: '10.500' }, { lotId: 'b', quantity: '14.750' }]);
    expect(r.covered).toBe('25.250'); expect(r.shortage).toBe('0.000');
  });
  it('reports a shortage', () => { const r = fifoPlan(lots, '100'); expect(r.covered).toBe('80.500'); expect(r.shortage).toBe('19.500'); });
  it('ignores an invalid quantity', () => { const r = fifoPlan(lots, 'abc'); expect(r.picks).toEqual([]); expect(r.shortage).toBe('0.000'); });
});

describe('issue form', () => {
  const base = { ...emptyIssueLine('1'), itemId: 'i1', quantity: '12.000', unit: 'kg' };
  it('needs item and quantity', () => expect(issueErrors([emptyIssueLine('1')], {})[0]).toEqual({ itemId: 'item_required', quantity: 'quantity_required' }));
  it('accepts automatic lots', () => expect(issueErrors([base], { i1: lots })[0]).toEqual({}));
  it('checks manual picks add up and fit the lots', () => {
    expect(issueErrors([{ ...base, manual: true }], { i1: lots })[0].picks).toBe('picks_required');
    expect(issueErrors([{ ...base, manual: true, picks: [{ lotId: 'a', quantity: '5.000' }] }], { i1: lots })[0].picks).toBe('picks_mismatch');
    expect(issueErrors([{ ...base, quantity: '12.000', manual: true, picks: [{ lotId: 'a', quantity: '12.000' }] }], { i1: lots })[0].picks).toBe('pick_exceeds_lot');
    expect(issueErrors([{ ...base, manual: true, picks: [{ lotId: 'a', quantity: '10.500' }, { lotId: 'b', quantity: '1.500' }] }], { i1: lots })[0]).toEqual({});
    expect(picksSum([{ quantity: '1.1' }, { quantity: 'x' }, { quantity: '2.2' }])).toBe('3.300');
  });
  it('builds the payload; unit only when not base, picks only when manual', () => {
    expect(issuePayload([base], { i1: 'kg' })).toEqual({ lines: [{ itemId: 'i1', quantity: '12.000' }] });
    expect(issuePayload([{ ...base, unit: 't', manual: true, picks: [{ lotId: 'a', quantity: '12.000' }, { lotId: 'b', quantity: ' ' }] }], { i1: 'kg' }))
      .toEqual({ lines: [{ itemId: 'i1', quantity: '12.000', unit: 't', lotPicks: [{ lotId: 'a', quantity: '12.000' }] }] });
  });
});

describe('output form', () => {
  const f = { ...emptyOutputForm(), quantity: '1000.000', pieces: '100', count: '3', piecesPerBundle: '30' };
  it('validates generate mode', () => {
    expect(outputErrors(f)).toEqual({});
    expect(outputErrors({ ...f, count: '0', piecesPerBundle: '', pieces: '' })).toEqual({ pieces: 'pieces_invalid', count: 'count_invalid', piecesPerBundle: 'pieces_invalid' });
    expect(outputErrors({ ...f, lengthM: '12,5' }).lengthM).toBe('length_invalid');
  });
  it('previews generated bundles that add up exactly, with a smaller last bundle', () => {
    const p = bundlePreview(f, '1000.000');
    expect(p && 'bundles' in p && p.bundles.map((b) => b.pieces)).toEqual([30, 30, 30, 10]);
    expect(p && 'bundles' in p && bundlesTotals(p.bundles)).toEqual({ pieces: 100, weightKg: '1000.000' });
  });
  it('previews the engine error when the plan is too big', () => {
    expect(bundlePreview({ ...f, count: '4' }, '1000.000')).toMatchObject({ error: 'bundle_pieces_mismatch', params: { expected: 100, got: 120 } });
    expect(bundlePreview({ ...f, quantity: '' }, '0')).toBeNull();
  });
  it('validates manual mode: weights all or none, pieces must match', () => {
    const m = { ...f, mode: 'manual' as const, manual: [{ key: 'a', pieces: '60', weightKg: '', lengthM: '' }, { key: 'b', pieces: '40', weightKg: '', lengthM: '' }] };
    expect(outputErrors(m)).toEqual({});
    expect(outputErrors({ ...m, manual: [{ ...m.manual[0]!, weightKg: '600' }, m.manual[1]!] }).manual).toBe('weights_all_or_none');
    expect(outputErrors({ ...m, manual: [{ ...m.manual[0]!, pieces: '0' }, m.manual[1]!] }).manual).toBe('manual_invalid');
    const p = bundlePreview(m, '1000.000');
    expect(p && 'bundles' in p && p.bundles.map((b) => b.weightKg)).toEqual(['600.000', '400.000']);
    expect(bundlePlanOf({ ...m, mode: 'none' })).toBeNull();
  });
  it('builds the payload', () => {
    expect(outputPayload(f)).toEqual({ quantity: '1000.000', unit: 'kg', pieces: 100, bundles: { mode: 'generate', count: 3, piecesPerBundle: 30 }, completeBatch: true });
    expect(outputPayload({ ...f, mode: 'none', completeBatch: false, notes: ' ok ' })).toEqual({ quantity: '1000.000', unit: 'kg', pieces: 100, completeBatch: false, notes: 'ok' });
  });
});

describe('flow layout', () => {
  const flow: Flow = {
    columns: 5, rows: 2,
    nodes: [
      { id: 'lot', kind: 'lot', labelKey: 'x', title: 'L1', column: 1, row: 0 }, { id: 'batch', kind: 'batch', labelKey: 'x', title: 'B', column: 2, row: 0 },
      { id: 'd1', kind: 'dispatch', labelKey: 'x', title: 'D1', column: 3, row: 0 }, { id: 'd2', kind: 'dispatch', labelKey: 'x', title: 'D2', column: 3, row: 1 },
    ],
    edges: [{ from: 'lot', to: 'batch', qty: '5.000' }, { from: 'batch', to: 'd1' }, { from: 'batch', to: 'd2' }, { from: 'ghost', to: 'd1' }],
  };
  it('places boxes in a grid and skips edges with missing nodes', () => {
    const l = flowLayout(flow);
    expect(l.boxes).toHaveLength(4); expect(l.edges).toHaveLength(3);
    const d1 = l.boxes.find((b) => b.id === 'd1')!; const d2 = l.boxes.find((b) => b.id === 'd2')!;
    expect(d2.y).toBeGreaterThan(d1.y); expect(d2.x).toBe(d1.x);
    expect(l.width).toBeGreaterThan(d1.x + d1.w); expect(l.height).toBeGreaterThan(d2.y + d2.h);
    expect(l.edges[0]!.qty).toBe('5.000'); expect(l.edges[0]!.d.startsWith('M')).toBe(true);
  });
  it('mirrors columns for right-to-left', () => {
    const ltr = flowLayout(flow); const rtl = flowLayout(flow, true);
    expect(rtl.boxes.find((b) => b.id === 'lot')!.x).toBeGreaterThan(rtl.boxes.find((b) => b.id === 'batch')!.x);
    expect(ltr.boxes.find((b) => b.id === 'lot')!.x).toBeLessThan(ltr.boxes.find((b) => b.id === 'batch')!.x);
  });
});

describe('scan text', () => {
  it('trims scanner line endings', () => expect(cleanScan('  RBR:B:ABC-1\r\n')).toBe('RBR:B:ABC-1'));
});
