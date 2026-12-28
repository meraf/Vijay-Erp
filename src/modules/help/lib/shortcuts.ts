export type ShortcutAction = { type: 'shortcuts' } | { type: 'help' } | { type: 'go'; href: string };

/** `g` followed by one of these opens the page. */
export const GO_TO: Readonly<Record<string, string>> = { h: '/', n: '/notifications', r: '/reports' };
export const CHORD_MS = 1500;

/**
 * What the shortcut list shows. Search (Ctrl/⌘+K) and the gate keys (F2, Ctrl+Enter) are handled by their own
 * screens; they are listed here so there is one place to look them up.
 */
export const SHORTCUTS = [
  { id: 'search', keys: ['Ctrl/⌘', 'K'] },
  { id: 'shortcuts', keys: ['?'] },
  { id: 'help', keys: ['H'] },
  { id: 'home', keys: ['G', 'H'] },
  { id: 'notifications', keys: ['G', 'N'] },
  { id: 'reports', keys: ['G', 'R'] },
  { id: 'next', keys: ['Tab'] },
  { id: 'choose', keys: ['Enter'] },
  { id: 'close', keys: ['Esc'] },
  { id: 'capture', keys: ['F2'], permission: 'weighbridge.operate' },
  { id: 'confirmCapture', keys: ['Ctrl', 'Enter'], permission: 'weighbridge.operate' },
] as const;

/** Single letters can be switched off (needed by some voice-control and assistive tools). Per device. */
export const SINGLE_KEYS_STORAGE = 'rebar.shortcuts.off';

export interface KeyPress {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

/**
 * Turns a key press into an action. `busy` means the person is typing or a dialog is open: nothing fires, so a
 * plate or a weight being typed is never taken as a command. `goAt` is when `g` was pressed, for two-key moves.
 */
export function readShortcut(e: KeyPress, state: { busy: boolean; goAt: number | null; now: number }): { action: ShortcutAction | null; goAt: number | null } {
  const none = { action: null, goAt: null };
  if (state.busy || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || e.defaultPrevented) return none;
  if (e.key === 'Shift') return { action: null, goAt: state.goAt };
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (state.goAt !== null && state.now - state.goAt <= CHORD_MS && GO_TO[key]) return { action: { type: 'go', href: GO_TO[key]! }, goAt: null };
  if (key === '?') return { action: { type: 'shortcuts' }, goAt: null };
  if (key === 'h') return { action: { type: 'help' }, goAt: null };
  if (key === 'g') return { action: null, goAt: state.now };
  return none;
}
