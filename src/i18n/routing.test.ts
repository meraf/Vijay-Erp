import { describe, expect, it } from 'vitest';
import { parseEnv } from '@/config/env';
import { defaultLocale, locales, routing } from './routing';

describe('i18n routing', () => {
  it('serves English, Hindi, Amharic and Oromiffa with English first', () => {
    expect([...routing.locales]).toEqual(['en', 'hi', 'am', 'om']);
    expect(routing.defaultLocale).toBe('en');
    expect(defaultLocale).toBe('en');
  });
  it('always puts the language in the URL and remembers it in a cookie', () => {
    expect(routing.localePrefix).toBe('always');
    expect(routing.localeCookie).toMatchObject({ name: 'NEXT_LOCALE', sameSite: 'lax' });
  });
  it('accepts every routed language as the DEFAULT_LOCALE setting', () => {
    expect(parseEnv({}).DEFAULT_LOCALE).toBe(defaultLocale);
    for (const locale of locales) expect(parseEnv({ DEFAULT_LOCALE: locale }).DEFAULT_LOCALE).toBe(locale);
  });
});
