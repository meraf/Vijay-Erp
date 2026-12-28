// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { useQcDate } from '@/modules/quality/components/use-qc';
import { useDateTime } from './components/use-bat';

const inLocale = (locale: string) => function Wrapper({ children }: { children: ReactNode }) {
  return <NextIntlClientProvider locale={locale} timeZone="Africa/Addis_Ababa" messages={{}}>{children}</NextIntlClientProvider>;
};

describe('screen dates', () => {
  // These are rendered on the server (UTC on Vercel) and again in the browser: both must write the same text.
  it.each([['batches', useDateTime], ['quality', useQcDate]])('%s: uses the plant time zone and the browser-safe language', (_name, hook) => {
    for (const locale of ['en', 'om']) {
      const { result } = renderHook(() => hook(), { wrapper: inLocale(locale) });
      expect(result.current('2026-12-26T22:00:00Z', false)).toBe('Dec 27, 2026');
    }
  });
});
