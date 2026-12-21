import { describe, expect, it } from 'vitest';
import { allTestsConform, shortHash, verifyPageUrl } from './certificate-view';

type Input = Parameters<typeof allTestsConform>[0];
const content = (overall: string, ...statuses: string[]) => ({
  inspection: { overall }, chemical: statuses.map((status) => ({ status })), mechanical: [], other: [],
}) as unknown as Input;

describe('certificate view', () => {
  it('builds the localised verify page address', () => {
    expect(verifyPageUrl('https://erp.example.com/', 'am', 'abc')).toBe('https://erp.example.com/am/verify/abc');
  });
  it('shortens a hash into readable groups', () => {
    expect(shortHash('0123456789abcdef0123456789abcdef')).toBe('0123 4567 89AB CDEF');
    expect(shortHash('')).toBe('');
  });
  it('announces conformity only for a clean pass', () => {
    expect(allTestsConform(content('pass', 'pass', 'reported'))).toBe(true);
    expect(allTestsConform(content('pass', 'pass', 'fail'))).toBe(false);
    expect(allTestsConform(content('fail', 'pass'))).toBe(false);
    expect(allTestsConform(content('pass', 'reported'))).toBe(false);
    expect(allTestsConform(content('pass'))).toBe(false);
  });
});
