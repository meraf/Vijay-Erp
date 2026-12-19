import { describe, expect, it } from 'vitest';
import { INSTALL_SNOOZE_MS, installMode, isIosDevice, isIosSafari, snoozed } from './pwa-logic';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

describe('device detection', () => {
  it('finds iPhones and iPads (also those posing as a Mac)', () => {
    expect(isIosDevice(SAFARI)).toBe(true);
    expect(isIosDevice(IPAD, 5)).toBe(true);
    expect(isIosDevice(IPAD, 0)).toBe(false);
  });
  it('tells Safari from other iOS browsers', () => {
    expect(isIosSafari(SAFARI)).toBe(true);
    expect(isIosSafari(CHROME_IOS)).toBe(false);
  });
});

describe('snoozed', () => {
  it('hides the prompt for 14 days after "Not now"', () => {
    const now = 10 * INSTALL_SNOOZE_MS;
    expect(snoozed(String(now - 1000), now)).toBe(true);
    expect(snoozed(String(now - INSTALL_SNOOZE_MS - 1), now)).toBe(false);
    expect(snoozed(null, now)).toBe(false);
    expect(snoozed('junk', now)).toBe(false);
  });
});

describe('installMode', () => {
  const base = { standalone: false, hasPromptEvent: false, ios: false, iosSafari: false, snoozedNow: false };
  it('offers the browser prompt when it fired', () => expect(installMode({ ...base, hasPromptEvent: true })).toBe('prompt'));
  it('shows iOS steps only in iOS Safari', () => {
    expect(installMode({ ...base, ios: true, iosSafari: true })).toBe('ios');
    expect(installMode({ ...base, ios: true })).toBe('none');
  });
  it('stays quiet when installed or snoozed', () => {
    expect(installMode({ ...base, hasPromptEvent: true, standalone: true })).toBe('none');
    expect(installMode({ ...base, hasPromptEvent: true, snoozedNow: true })).toBe('none');
  });
});
