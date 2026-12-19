import { describe, expect, it } from 'vitest';
import { isTrustedOrigin, type OriginInput } from './lib/origin';

const base: OriginInput = { method: 'POST', origin: null, referer: null, secFetchSite: null, host: 'erp.plant.local:3000', forwardedHost: null, allowed: ['https://erp.example.com'] };

describe('CSRF guard (isTrustedOrigin)', () => {
  it('lets every safe method through', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get']) expect(isTrustedOrigin({ ...base, method, origin: 'https://evil.example' })).toBe(true);
  });
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('checks %s', (method) => {
    expect(isTrustedOrigin({ ...base, method, origin: 'http://erp.plant.local:3000' })).toBe(true);
    expect(isTrustedOrigin({ ...base, method, origin: 'https://evil.example' })).toBe(false);
  });
  it('is not fooled by look-alike hosts, other ports or userinfo tricks', () => {
    expect(isTrustedOrigin({ ...base, origin: 'https://erp.example.com.evil.example' })).toBe(false);
    expect(isTrustedOrigin({ ...base, origin: 'http://erp.plant.local:4000' })).toBe(false);
    expect(isTrustedOrigin({ ...base, origin: 'https://erp.example.com@evil.example' })).toBe(false);
    expect(isTrustedOrigin({ ...base, origin: 'not a url' })).toBe(false);
  });
  it('an explicit foreign Origin wins over a friendly Referer or Sec-Fetch-Site', () => {
    expect(isTrustedOrigin({ ...base, origin: 'https://evil.example', referer: 'http://erp.plant.local:3000/', secFetchSite: 'same-origin' })).toBe(false);
  });
  it('trusts the forwarded host behind a proxy', () => {
    expect(isTrustedOrigin({ ...base, host: 'internal:3000', forwardedHost: 'erp.plant.local', origin: 'http://erp.plant.local' })).toBe(true);
  });
  it('refuses a write that says nothing about where it came from', () => {
    expect(isTrustedOrigin(base)).toBe(false);
    expect(isTrustedOrigin({ ...base, origin: 'null', secFetchSite: 'cross-site' })).toBe(false);
  });
  it('accepts user-initiated navigations (Sec-Fetch-Site none) and same-site referers', () => {
    expect(isTrustedOrigin({ ...base, secFetchSite: 'none' })).toBe(true);
    expect(isTrustedOrigin({ ...base, secFetchSite: 'same-site' })).toBe(false);
    expect(isTrustedOrigin({ ...base, referer: 'http://erp.plant.local:3000/en/login' })).toBe(true);
  });
});
