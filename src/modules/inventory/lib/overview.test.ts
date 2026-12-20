import { describe, expect, it } from 'vitest';
import { typeSummary } from './overview';

describe('typeSummary', () => {
  it('orders the known types and counts items needing attention', () => {
    const rows = typeSummary([
      { type: 'finished_product', items: 4, low: 1, out: 0 },
      { type: 'raw_material', items: 10, low: 2, out: 3 },
      { type: 'scrap', items: 0, low: 0, out: 0 },
    ]);
    expect(rows.map((r) => r.type)).toEqual(['raw_material', 'scrap', 'finished_product']);
    expect(rows[0]).toMatchObject({ attention: 5, okItems: 5, okShare: 50 });
    expect(rows[1]).toMatchObject({ attention: 0, okItems: 0, okShare: 100 });
    expect(rows[2]).toMatchObject({ okItems: 3, okShare: 75 });
  });
  it('never goes below zero and puts unknown types last', () => {
    const rows = typeSummary([{ type: 'zeta', items: 1, low: 2, out: 0 }, { type: 'scrap', items: 1, low: 0, out: 0 }]);
    expect(rows.map((r) => r.type)).toEqual(['scrap', 'zeta']);
    expect(rows[1]!.okItems).toBe(0);
  });
});
