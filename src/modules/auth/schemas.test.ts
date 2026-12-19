import { describe, expect, it } from 'vitest';
import { changePasswordSchema, loginSchema, setupSchema } from './lib/schemas';

describe('auth schemas', () => {
  it('trims the username and requires both login fields', () => {
    expect(loginSchema.parse({ username: '  ada ', password: 'x' }).username).toBe('ada');
    expect(loginSchema.safeParse({ username: '', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ username: 'ada', password: '' }).success).toBe(false);
  });
  it('limits the length of every field so a huge body cannot reach bcrypt', () => {
    expect(loginSchema.safeParse({ username: 'ada', password: 'x'.repeat(201) }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ current: 'x', next: 'y'.repeat(201) }).success).toBe(false);
  });
  it('accepts a valid setup and defaults the language to English', () => {
    const parsed = setupSchema.parse({ fullName: 'Ravi Kumar', username: 'ravi.kumar', password: 'Zx9#kLm2Qw' });
    expect(parsed.locale).toBe('en');
  });
  it('rejects short or odd usernames and unknown languages with translatable messages', () => {
    const bad = (v: object) => setupSchema.safeParse({ fullName: 'Ravi', username: 'ravi', password: 'p', ...v });
    expect(bad({ username: 'ab' }).error?.issues[0]?.message).toBe('auth.validation.username_short');
    expect(bad({ username: 'ravi kumar' }).error?.issues[0]?.message).toBe('auth.validation.username_chars');
    expect(bad({ locale: 'fr' }).success).toBe(false);
  });
});
