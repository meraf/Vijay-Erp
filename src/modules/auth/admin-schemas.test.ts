import { describe, expect, it } from 'vitest';
import {
  namesSchema, profileUpdateSchema, roleCreateSchema, roleKeySchema, rolePermissionsSchema, roleKeyParams, userCreateSchema, userListQuery, userUpdateSchema,
} from './lib/admin-schemas';
import { ROLE_KEYS } from './lib/roles';

describe('user schemas', () => {
  it('fills the defaults of a new user', () => {
    const parsed = userCreateSchema.parse({ username: 'abebe.k', fullName: 'Abebe Kebede' });
    expect(parsed).toEqual({ username: 'abebe.k', fullName: 'Abebe Kebede', email: '', locale: 'en', roles: [] });
  });
  it('rejects a bad username, name and e-mail', () => {
    expect(userCreateSchema.safeParse({ username: 'ab', fullName: 'Abebe' }).success).toBe(false);
    expect(userCreateSchema.safeParse({ username: 'abebe k', fullName: 'Abebe' }).success).toBe(false);
    expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'A' }).success).toBe(false);
    expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'Abebe', email: 'not-an-email' }).success).toBe(false);
    expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'Abebe', email: 'a@b.co' }).success).toBe(true);
  });
  it('accepts a language name in any of the four scripts', () => {
    expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'አበበ ከበደ' }).success).toBe(true);
    expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'विजय कुमार' }).success).toBe(true);
  });
  it('an update must change something', () => {
    expect(userUpdateSchema.safeParse({}).success).toBe(false);
    expect(userUpdateSchema.safeParse({ locale: 'om' }).success).toBe(true);
    expect(userUpdateSchema.safeParse({ locale: 'fr' }).success).toBe(false);
  });
  it('reads list filters from a query string with defaults and limits', () => {
    expect(userListQuery.parse({})).toMatchObject({ q: '', status: 'all', sort: 'fullName', dir: 'asc', page: 1, pageSize: 20 });
    expect(userListQuery.parse({ page: '3', pageSize: '50', status: 'locked' })).toMatchObject({ page: 3, pageSize: 50, status: 'locked' });
    expect(userListQuery.safeParse({ pageSize: '5000' }).success).toBe(false);
    expect(userListQuery.safeParse({ sort: 'password_hash' }).success).toBe(false);
    expect(userListQuery.parse({ role: 'NOT A KEY!' }).role).toBeUndefined();
  });
});

describe('role schemas', () => {
  it('accepts snake_case keys; a new role needs 3 to 40 characters', () => {
    expect(roleKeySchema.safeParse('night_shift').success).toBe(true);
    for (const bad of ['a', 'Night', '1abc', 'has space', 'x'.repeat(41), 'drop;table']) expect(roleKeySchema.safeParse(bad).success).toBe(false);
    for (const short of ['ab', 'hr']) expect(roleCreateSchema.safeParse({ key: short, names: { en: 'Short' } }).success).toBe(false);
  });
  it('every seeded role can be assigned, filtered and edited', () => {
    for (const key of ROLE_KEYS) {
      expect(userCreateSchema.safeParse({ username: 'abebe', fullName: 'Abebe', roles: [key] }).success, key).toBe(true);
      expect(userListQuery.parse({ role: key }).role, key).toBe(key);
      expect(roleKeyParams.safeParse({ key }).success, key).toBe(true);
    }
  });
  it('needs the English name; other languages are optional', () => {
    expect(namesSchema.safeParse({ en: 'Night lead' }).success).toBe(true);
    expect(namesSchema.safeParse({ hi: 'रात' }).success).toBe(false);
    expect(namesSchema.safeParse({ en: 'N' }).success).toBe(false);
  });
  it('creates a role with no permissions by default', () => {
    expect(roleCreateSchema.parse({ key: 'night_lead', names: { en: 'Night lead' } })).toMatchObject({ permissions: [], description: '' });
  });
  it('checks permission keys', () => {
    expect(rolePermissionsSchema.safeParse({ permissions: ['users.view', 'weighbridge.manual_weight'] }).success).toBe(true);
    expect(rolePermissionsSchema.safeParse({ permissions: ['users view'] }).success).toBe(false);
    expect(rolePermissionsSchema.safeParse({ permissions: ['*'] }).success).toBe(false);
  });
  it('a profile needs a name, e-mail may be empty', () => {
    expect(profileUpdateSchema.safeParse({ fullName: 'Abebe', email: '', locale: 'am' }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ fullName: '', email: '', locale: 'am' }).success).toBe(false);
  });
});
