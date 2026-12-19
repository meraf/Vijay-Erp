/** Pure helpers for the install prompt (device detection, "not now" memory). */
export const INSTALL_DISMISS_KEY = 'pwa.install.dismissedAt';
export const INSTALL_SNOOZE_MS = 14 * 24 * 3600 * 1000;

export function isIosDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1; // iPadOS reports itself as a Mac
}

/** iOS can install only from Safari; other iOS browsers cannot add to the home screen on older versions. */
export function isIosSafari(userAgent: string): boolean {
  return /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(userAgent);
}

export function snoozed(dismissedAt: string | number | null | undefined, now: number): boolean {
  const at = Number(dismissedAt);
  return Number.isFinite(at) && at > 0 && now - at < INSTALL_SNOOZE_MS;
}

export type InstallMode = 'none' | 'prompt' | 'ios';
export function installMode(input: { standalone: boolean; hasPromptEvent: boolean; ios: boolean; iosSafari: boolean; snoozedNow: boolean }): InstallMode {
  if (input.standalone || input.snoozedNow) return 'none';
  if (input.hasPromptEvent) return 'prompt';
  return input.ios && input.iosSafari ? 'ios' : 'none';
}
