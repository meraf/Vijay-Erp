import { defineRouting } from 'next-intl/routing';

export const locales = ['en', 'hi', 'am', 'om'] as const;
export type AppLocale = (typeof locales)[number];
export const defaultLocale: AppLocale = 'en';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

/** Every URL carries its language (/en, /hi, /am, /om); the last choice is remembered in a cookie. */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'always',
  localeCookie: { name: LOCALE_COOKIE, maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' },
});
