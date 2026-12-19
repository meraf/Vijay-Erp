import { describe, expect, it } from 'vitest';
import { classifyRequest, isSensitivePage, localeOfPath, offlinePath, stripLocalePrefix, type SwRequestInfo } from './sw-rules';

const req = (over: Partial<SwRequestInfo> & { pathname: string }): SwRequestInfo => ({ method: 'GET', navigation: false, destination: '', sameOrigin: true, ...over });

describe('classifyRequest', () => {
  it('never caches health, sync status, auth, audit, payroll or personal API routes', () => {
    for (const p of ['/api/health', '/api/sync/status', '/api/auth/login', '/api/audit/events', '/api/payroll/runs', '/api/me', '/api/users', '/api/files/abc'])
      expect(classifyRequest(req({ pathname: p }))).toBe('never');
  });
  it('serves only the allow-listed API GET stale-while-revalidate', () => {
    expect(classifyRequest(req({ pathname: '/api/masterdata/snapshot' }))).toBe('swr');
    expect(classifyRequest(req({ pathname: '/api/masterdata/items' }))).toBe('never');
  });
  it('leaves writes and other origins alone', () => {
    expect(classifyRequest(req({ pathname: '/api/masterdata/items', method: 'POST' }))).toBe('none');
    expect(classifyRequest(req({ pathname: '/_next/static/a.js', sameOrigin: false }))).toBe('none');
  });
  it('caches build assets, icons and fonts first', () => {
    expect(classifyRequest(req({ pathname: '/_next/static/chunks/app.js', destination: 'script' }))).toBe('static');
    expect(classifyRequest(req({ pathname: '/icons/icon-192.png', destination: 'image' }))).toBe('static');
    expect(classifyRequest(req({ pathname: '/fonts/x.woff2', destination: 'font' }))).toBe('static');
  });
  it('handles pages network-first, except sensitive ones', () => {
    expect(classifyRequest(req({ pathname: '/hi/inventory/stock', navigation: true, destination: 'document' }))).toBe('page');
    for (const p of ['/en/login', '/am/audit', '/om/payroll/runs', '/hi/hr/employees', '/en/account', '/en/change-password', '/en/users'])
      expect(classifyRequest(req({ pathname: p, navigation: true }))).toBe('never');
  });
  it('does not touch the worker script itself', () => expect(classifyRequest(req({ pathname: '/sw.js', destination: 'script' }))).toBe('never'));
});

describe('helpers', () => {
  it('strips the language prefix', () => {
    expect(stripLocalePrefix('/am/audit/events')).toBe('/audit/events');
    expect(stripLocalePrefix('/hi')).toBe('/');
    expect(stripLocalePrefix('/audit')).toBe('/audit');
  });
  it('matches whole path segments only', () => {
    expect(isSensitivePage('/en/audit')).toBe(true);
    expect(isSensitivePage('/en/auditors-guide')).toBe(false);
  });
  it('picks the fallback language from the path', () => {
    expect(offlinePath(localeOfPath('/om/batches'))).toBe('/om/offline');
    expect(offlinePath(localeOfPath('/unknown/x'))).toBe('/en/offline');
  });
});
