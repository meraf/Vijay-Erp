import { describe, expect, it } from 'vitest';
import { isCronAuthorized, safeEqual } from './lib/cron-secret';

const SECRET = 'a-long-cron-secret-1234';
const h = (init: Record<string, string>) => new Headers(init);

describe('safeEqual', () => {
  it('compares whole strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
});

describe('isCronAuthorized', () => {
  it('accepts the Bearer token and the X-Cron-Secret header', () => {
    expect(isCronAuthorized(h({ authorization: `Bearer ${SECRET}` }), SECRET)).toBe(true);
    expect(isCronAuthorized(h({ 'x-cron-secret': SECRET }), SECRET)).toBe(true);
  });
  it('rejects a wrong, missing or malformed secret', () => {
    expect(isCronAuthorized(h({ authorization: 'Bearer nope' }), SECRET)).toBe(false);
    expect(isCronAuthorized(h({ authorization: SECRET }), SECRET)).toBe(false);
    expect(isCronAuthorized(h({}), SECRET)).toBe(false);
  });
  it('stays closed when no usable secret is configured', () => {
    expect(isCronAuthorized(h({ authorization: 'Bearer ' }), undefined)).toBe(false);
    expect(isCronAuthorized(h({ authorization: 'Bearer short' }), 'short')).toBe(false);
  });
});
