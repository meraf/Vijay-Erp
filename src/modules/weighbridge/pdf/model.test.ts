import { expect, it } from 'vitest';
import type { ReportData } from '../server/detail';
import { buildReportModel } from './model';

const long = 'ሀ'.repeat(120);
const data = {
  reportNo: 'WB-1', type: 'buying', party: { names: { en: 'P', am: long } }, item: { names: { en: 'I' }, baseUnit: 'kg' },
  allocations: [], stockLinks: [], events: [],
  passes: ['arrival', 'departure'].map((kind) => ({ kind, confirmations: [], images: [{ slot: 'front', evidenceId: null, missingReason: 'unplugged' }] })),
} as unknown as ReportData;

it('keeps long names and marks a missing photo', () => {
  const m = buildReportModel(data, { locale: 'am', timeZone: 'UTC', kind: 'full' });
  expect(m.party).toBe(long);
  expect(m.passes[0]!.images[0]).toMatchObject({ key: null, reason: 'unplugged' });
});

it('leaves departure and weights off the arrival slip', () => {
  const m = buildReportModel(data, { locale: 'en', timeZone: 'UTC', kind: 'arrival_slip' });
  expect(m.passes).toHaveLength(1);
  expect(m.weights).toBeNull();
});
