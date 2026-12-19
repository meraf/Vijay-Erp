import { describe, expect, it } from 'vitest';
import { toClientUser, clientCan } from './lib/client-user';
import { isPublicPath, loginPath, nextQuery, postLoginTarget, safeNext, splitLocale, stripLocale } from './lib/public-paths';
import { ACCOUNT_PATH, landingFor, resolveLanding, SYSTEM_ROLES } from './lib/roles';

const perms = (...p: string[]) => new Set(p);

describe('landingFor', () => {
  it('uses the most senior role when only roles are known', () => {
    expect(landingFor(['hr', 'manager'])).toBe('/dashboard');
    expect(landingFor(['weighbridge_operator'])).toBe('/weighbridge');
    expect(landingFor([])).toBe('/dashboard');
  });
  it('skips a landing page the user may not open', () => {
    expect(landingFor({ roles: ['store_keeper'], permissions: perms('inventory.view') })).toBe('/inventory/stock');
    expect(landingFor({ roles: ['store_keeper'], permissions: perms('batches.view') })).toBe('/batches');
    expect(landingFor({ roles: ['hr', 'auditor'], permissions: perms('audit.view') })).toBe('/audit');
  });
  it('lets admin open any page and sends a user with nothing to "/"', () => {
    expect(landingFor({ roles: ['admin'], permissions: perms() })).toBe('/dashboard');
    expect(landingFor({ roles: ['production'], permissions: perms() })).toBe('/');
    expect(landingFor({ roles: [], permissions: perms() })).toBe('/');
  });
  it('accepts permissions as an array too', () => {
    expect(landingFor({ roles: ['qc_manager'], permissions: ['quality.approve'] })).toBe('/quality/approvals');
  });
});

describe('resolveLanding', () => {
  it('goes to the role page once it exists, else to the account page, never to a missing page', () => {
    const user = { roles: ['weighbridge_operator'], permissions: perms('weighbridge.view') };
    expect(resolveLanding(user, [])).toBe(ACCOUNT_PATH);
    expect(resolveLanding(user, ['/inventory/stock'])).toBe(ACCOUNT_PATH);
    expect(resolveLanding(user, ['/weighbridge'])).toBe('/weighbridge');
  });
  it('keeps "/" for a user without any usable page', () => {
    expect(resolveLanding({ roles: [], permissions: perms() }, ['/dashboard'])).toBe('/');
  });
  it('knows a landing page for every system role', () => {
    for (const role of SYSTEM_ROLES) expect(role.landing.startsWith('/')).toBe(true);
  });
});

describe('paths', () => {
  it('splits and strips the language prefix', () => {
    expect(splitLocale('/hi/inventory/stock')).toEqual({ locale: 'hi', rest: '/inventory/stock' });
    expect(splitLocale('/am')).toEqual({ locale: 'am', rest: '/' });
    expect(splitLocale('/inventory')).toEqual({ locale: null, rest: '/inventory' });
    expect(stripLocale('/hi/audit?x=1#top')).toBe('/audit?x=1#top');
  });
  it('keeps sign-in, setup, verify and offline public, and nothing else', () => {
    for (const p of ['/login', '/setup', '/verify', '/verify/abc', '/offline']) expect(isPublicPath(p, 'production')).toBe(true);
    for (const p of ['/', '/dashboard', '/loginx', '/api/audit', '/account']) expect(isPublicPath(p, 'production')).toBe(false);
    expect(isPublicPath('/dev/ui', 'production')).toBe(false);
    expect(isPublicPath('/dev/ui', 'development')).toBe(true);
  });
  it('accepts only same-site paths as the next target', () => {
    expect(safeNext('/hi/audit?x=1')).toBe('/hi/audit?x=1');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil', 'javascript:alert(1)', '/a\nb', '', null, undefined]) expect(safeNext(bad as string | null | undefined)).toBeNull();
  });
  it('builds the sign-in address and brings people back to a real page', () => {
    expect(loginPath('hi', '/hi/audit')).toBe('/hi/login?next=%2Fhi%2Faudit');
    expect(loginPath('en', '/en')).toBe('/en/login');
    expect(loginPath('en', '/en/login')).toBe('/en/login');
    expect(nextQuery('//evil.example')).toBe('');
  });
  it('chooses where to go after sign-in', () => {
    const base = { landing: '/inventory/stock', mustChangePassword: false };
    expect(postLoginTarget({ ...base, mustChangePassword: true, next: '/en/audit' })).toBe('/change-password');
    expect(postLoginTarget({ ...base, next: '/hi/audit?x=1' })).toBe('/audit?x=1');
    expect(postLoginTarget({ ...base, next: '/en/login' })).toBe('/inventory/stock');
    expect(postLoginTarget({ ...base, next: '/en' })).toBe('/inventory/stock');
    expect(postLoginTarget({ ...base, next: 'https://evil.example' })).toBe('/inventory/stock');
    expect(postLoginTarget(base)).toBe('/inventory/stock');
  });
});

describe('client user', () => {
  const user = { id: 'u', username: 'ada', fullName: 'Ada', locale: 'en' as const, roles: ['store_keeper'], permissions: perms('b.x', 'a.x'), mustChangePassword: false };
  it('turns permissions into a sorted array and flags admins', () => {
    expect(toClientUser(user)).toMatchObject({ permissions: ['a.x', 'b.x'], isAdmin: false });
    expect(toClientUser({ ...user, roles: ['admin'] }).isAdmin).toBe(true);
  });
  it('applies the same rule as the server', () => {
    expect(clientCan(toClientUser(user), 'a.x')).toBe(true);
    expect(clientCan(toClientUser(user), 'c.x')).toBe(false);
    expect(clientCan(toClientUser({ ...user, roles: ['admin'] }), 'c.x')).toBe(true);
    expect(clientCan(null, 'a.x')).toBe(false);
  });
});
