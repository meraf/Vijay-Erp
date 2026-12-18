import { render, type RenderOptions } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import errors from '../../messages/en/errors.json';
import lang from '../../messages/en/lang.json';
import ui from '../../messages/en/ui.json';

const messages = { ui, lang, errors };

/** Renders with the English messages the UI kit needs. */
export function renderWithIntl(element: ReactElement, options?: RenderOptions) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {element}
    </NextIntlClientProvider>,
    options,
  );
}
