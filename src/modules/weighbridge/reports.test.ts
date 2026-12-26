import { describe, expect, it } from 'vitest';
import { missingFilters, reportFields, reportFormats } from '@/modules/reports/server/run';
import { percent, tonnes } from './lib/report-logic';
import { weighbridgeRecords, weighbridgeStatement } from './reports';

describe('weighbridge reports', () => {
  it('offers parties, materials and operators by name', () => {
    expect(reportFields(weighbridgeRecords).filter((f) => f.kind === 'lookup').map((f) => [f.key, (f as { lookup: string }).lookup]))
      .toEqual([['party', 'party'], ['material', 'material'], ['operator', 'operator']]);
    expect(reportFields(weighbridgeRecords).find((f) => f.key === 'corrections')?.kind).toBe('boolean');
  });
  it('asks for the party before a statement, and offers no PDF of the full export', () => {
    expect(missingFilters(weighbridgeStatement, {})).toEqual(['party']);
    expect(missingFilters(weighbridgeStatement, { party: 'x' })).toEqual([]);
    expect(reportFormats(weighbridgeRecords)).toEqual(['xlsx', 'csv']);
  });
  it('works out rates and tonnes without floating point', () => {
    expect(percent(1, 3)).toBe('33.3');
    expect(percent(0, 0)).toBeNull();
    expect(tonnes('12345.678')).toBe('12.345678');
    expect(tonnes(null)).toBeNull();
  });
});
