// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import weighbridge from '../../../messages/en/weighbridge.json';
import { FullscreenButton } from './components/FullscreenButton';

const show = (auto: boolean) => render(
  <NextIntlClientProvider locale="en" messages={{ weighbridge }}>
    <FullscreenButton auto={auto} />
    <p>gate</p>
  </NextIntlClientProvider>,
);

describe('gate full screen', () => {
  const request = vi.fn(async () => undefined);
  const supported = (value: boolean) => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value });
    Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: request });
  };
  afterEach(() => { cleanup(); request.mockClear(); });

  it('enters on the first tap only, when the setting is on', () => {
    supported(true);
    show(true);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('gate'));
    fireEvent.click(screen.getByText('gate'));
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('waits for the button when the setting is off', () => {
    supported(true);
    show(false);
    fireEvent.click(screen.getByText('gate'));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: weighbridge.actions.fullscreen }));
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('is hidden where the browser cannot go full screen', () => {
    supported(false);
    show(true);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
