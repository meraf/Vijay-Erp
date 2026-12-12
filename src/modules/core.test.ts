import { expect, it } from 'vitest';
import { findBrokenRecord, GENESIS_HASH, hashRecord } from './audit/lib/chain';
import { isValidTemplate, renderNumber, scopeKey } from './numbering/lib/template';

it('numbers by plant date and rejects repeating formats', () => {
  const at = new Date('2026-12-31T22:00:00Z');
  const timeZone = 'Africa/Addis_Ababa';
  expect(renderNumber('{PREFIX}-{YYYY}-{SEQ:6}', { seq: 7, prefix: 'WB', at, timeZone })).toBe('WB-2027-000007');
  expect(scopeKey('yearly', at, timeZone)).toBe('2027');
  expect(isValidTemplate('{PREFIX}-{SEQ:6}', 'yearly')).toBe(false);
});
it('detects audit tampering', async () => {
  const record = { id: 'a', action: 'create', after: { qty: '1.000' } };
  const row = { ...record, prevHash: GENESIS_HASH, rowHash: await hashRecord(record, GENESIS_HASH) };
  expect(await findBrokenRecord([row])).toBeNull();
  expect(await findBrokenRecord([{ ...row, after: { qty: '9.000' } }])).toBe('a');
});
