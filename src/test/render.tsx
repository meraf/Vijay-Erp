import { render, type RenderOptions } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import errors from '../../messages/en/errors.json';
import lang from '../../messages/en/lang.json';
import ui from '../../messages/en/ui.json';

const messages = { ui, lang, errors };

const withIntl = (element: ReactElement) => (
  <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
    {element}
  </NextIntlClientProvider>
);

/** Renders with the English messages the UI kit needs. `rerender` keeps the provider, so a re-render never loses the messages. */
export function renderWithIntl(element: ReactElement, options?: RenderOptions) {
  const result = render(withIntl(element), options);
  return { ...result, rerender: (next: ReactElement) => result.rerender(withIntl(next)) };
}
