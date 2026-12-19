import { describe, expect, it } from 'vitest';
import { COMMON_PASSWORDS } from './lib/common-passwords';
import { afterFailure, isLocked } from './lib/lockout';
import { isTrustedOrigin, type OriginInput } from './lib/origin';
import { checkPassword, isCommonPassword, MAX_PASSWORD_BYTES } from './lib/password';
import { DEFAULT_LANDING, grantsFor, landingFor, ROLE_KEYS, SYSTEM_ROLES } from './lib/roles';
import { constantTimeEqual, hashSessionToken, newSessionToken } from './lib/secure';
import { can } from './lib/types';
import { readSessionToken, sessionCookie } from './server/cookie';

describe('password policy', () => {
  it('bundles at least 200 unique lower-case common passwords', () => {
    expect(COMMON_PASSWORDS.length).toBeGreaterThanOrEqual(200);
    expect(new Set(COMMON_PASSWORDS).size).toBe(COMMON_PASSWORDS.length);
    expect(COMMON_PASSWORDS.every((p) => p === p.toLowerCase())).toBe(true);
  });
  it('requires the configured minimum length, counted in characters', () => {
    expect(checkPassword('Short1!x')?.code).toBe('password_too_short');
    expect(checkPassword('Short1!x', { minLength: 8 })).toBeNull();
    expect(checkPassword('Zx9#kLm2Qw')).toBeNull();
    expect(checkPassword('ሰላም-ሰላም-ሰላም-1')).toBeNull();
  });
  it('rejects common passwords in any case and with trailing or leading decoration', () => {
    expect(isCommonPassword('Password')).toBe(true);
    expect(checkPassword('PASSWORD123')?.code).toBe('password_common');
    expect(checkPassword('Welcome2026!')?.code).toBe('password_common');
    expect(checkPassword('2026Steelmill')).toBeNull();
  });
  it('rejects repetition, the username, and passwords bcrypt would truncate', () => {
    expect(checkPassword('aaaaaaaaaaaa')?.code).toBe('password_repetitive');
    expect(checkPassword('abcabcabcabc')?.code).toBe('password_repetitive');
    expect(checkPassword('Ravi-Kumar-77x', { username: 'ravi-kumar' })?.code).toBe('password_contains_username');
    expect(checkPassword('a1!'.repeat(30) + 'Qz')?.code).toBe('password_too_long');
    expect(MAX_PASSWORD_BYTES).toBe(72);
  });
});

describe('lockout', () => {
  const policy = { maxAttempts: 3, lockoutMinutes: 15 };
  const now = new Date('2026-12-19T10:00:00.000Z');
  it('counts failures and locks on the last allowed one', () => {
    expect(afterFailure(0, now, policy)).toEqual({ failedAttempts: 1, lockedUntil: null });
    expect(afterFailure(1, now, policy)).toEqual({ failedAttempts: 2, lockedUntil: null });
    const locked = afterFailure(2, now, policy);
    expect(locked.failedAttempts).toBe(0);
    expect(locked.lockedUntil?.toISOString()).toBe('2026-12-19T10:15:00.000Z');
  });
  it('is locked only until the instant passes', () => {
    const until = new Date('2026-12-19T10:15:00.000Z');
    expect(isLocked(until, new Date('2026-12-19T10:14:59.999Z'))).toBe(true);
    expect(isLocked(until, until)).toBe(false);
    expect(isLocked(null, now)).toBe(false);
  });
});

describe('session tokens and comparison', () => {
  it('makes 43-character url-safe tokens that never repeat', () => {
    const a = newSessionToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(a);
  });
  it('hashes tokens deterministically and differently from the token', async () => {
    const t = newSessionToken();
    expect(await hashSessionToken(t)).toBe(await hashSessionToken(t));
    expect(await hashSessionToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashSessionToken(t)).not.toBe(t);
  });
  it('compares strings of unequal length and content correctly', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(true);
    expect(constantTimeEqual('', 'a')).toBe(false);
  });
});

describe('session cookie', () => {
  it('uses the strict __Host- form only in production over https', () => {
    expect(sessionCookie({ PUBLIC_BASE_URL: 'https://erp.example.com' }, 'production')).toMatchObject({ name: '__Host-rebar_session', options: { secure: true, httpOnly: true, sameSite: 'lax', path: '/' } });
    expect(sessionCookie({ PUBLIC_BASE_URL: 'http://192.168.1.10:3000' }, 'production')).toMatchObject({ name: 'rebar_session', options: { secure: false, httpOnly: true } });
    expect(sessionCookie({ PUBLIC_BASE_URL: 'https://erp.example.com' }, 'development').options.secure).toBe(false);
  });
  it('reads only well-formed tokens of the right cookie', () => {
    const token = newSessionToken();
    expect(readSessionToken(`a=1; rebar_session=${token}; b=2`, 'rebar_session')).toBe(token);
    expect(readSessionToken('rebar_session=short', 'rebar_session')).toBeNull();
    expect(readSessionToken(`other=${token}`, 'rebar_session')).toBeNull();
    expect(readSessionToken(null, 'rebar_session')).toBeNull();
  });
});

describe('origin check', () => {
  const base: OriginInput = { method: 'POST', origin: null, referer: null, secFetchSite: null, host: 'erp.local', forwardedHost: null, allowed: ['https://erp.example.com'] };
  it('lets reads through and accepts our own host or an allowed origin', () => {
    expect(isTrustedOrigin({ ...base, method: 'GET' })).toBe(true);
    expect(isTrustedOrigin({ ...base, origin: 'http://erp.local' })).toBe(true);
    expect(isTrustedOrigin({ ...base, origin: 'https://erp.example.com' })).toBe(true);
    expect(isTrustedOrigin({ ...base, origin: 'https://erp.example.com', host: 'internal:3000', forwardedHost: 'erp.example.com' })).toBe(true);
  });
  it('rejects foreign, null and missing origins', () => {
    expect(isTrustedOrigin({ ...base, origin: 'https://evil.example' })).toBe(false);
    expect(isTrustedOrigin({ ...base, origin: 'null' })).toBe(false);
    expect(isTrustedOrigin(base)).toBe(false);
  });
  it('falls back to Sec-Fetch-Site and Referer when Origin is absent', () => {
    expect(isTrustedOrigin({ ...base, secFetchSite: 'same-origin' })).toBe(true);
    expect(isTrustedOrigin({ ...base, secFetchSite: 'cross-site' })).toBe(false);
    expect(isTrustedOrigin({ ...base, referer: 'http://erp.local/dashboard' })).toBe(true);
    expect(isTrustedOrigin({ ...base, referer: 'http://evil.example/x' })).toBe(false);
  });
});

describe('roles', () => {
  it('defines the ten system roles with names in all four languages', () => {
    expect(ROLE_KEYS).toEqual(['admin', 'manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor']);
    for (const role of SYSTEM_ROLES) {
      for (const lang of ['en', 'hi', 'am', 'om'] as const) expect(role.names[lang].length).toBeGreaterThan(1);
      expect(role.landing.startsWith('/')).toBe(true);
    }
  });
  it('sends each role to its own landing page, most senior role first', () => {
    expect(landingFor(['weighbridge_operator'])).toBe('/weighbridge');
    expect(landingFor(['store_keeper'])).toBe('/inventory/stock');
    expect(landingFor(['production'])).toBe('/batches');
    expect(landingFor(['quality_technician'])).toBe('/quality/inspections');
    expect(landingFor(['qc_manager'])).toBe('/quality/approvals');
    expect(landingFor(['hr'])).toBe('/attendance');
    expect(landingFor(['auditor'])).toBe('/audit');
    expect(landingFor(['hr', 'manager'])).toBe('/dashboard');
    expect(landingFor([])).toBe(DEFAULT_LANDING);
  });
  it('collects a role\'s grants without duplicates', () => {
    expect(grantsFor('hr', { hr: ['b', 'a', 'b'] })).toEqual(['a', 'b']);
    expect(grantsFor('missing', {})).toEqual([]);
  });
});

describe('permission check', () => {
  const user = (roles: string[], permissions: string[]) => ({ roles, permissions: new Set(permissions) });
  it('admin holds every permission, others only what they were granted', () => {
    expect(can(user(['admin'], []), 'anything.at_all')).toBe(true);
    expect(can(user(['store_keeper'], ['inventory.view']), 'inventory.view')).toBe(true);
    expect(can(user(['store_keeper'], ['inventory.view']), 'inventory.adjust')).toBe(false);
    expect(can(null, 'inventory.view')).toBe(false);
  });
});
