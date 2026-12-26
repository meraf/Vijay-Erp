export type Level = 'ok' | 'warn' | 'bad' | 'off';
export interface Check { id: 'database' | 'migrations' | 'storage' | 'clock' | 'signing' | 'backup' | 'disk' | 'maintenance' | 'ocr' | 'gateway' | 'cameras' | 'sync'; level: Level; code: string; value?: number }

/** `warn` and `bad` are inclusive lower limits. */
export const above = (value: number, warn: number, bad: number): Level => (value >= bad ? 'bad' : value >= warn ? 'warn' : 'ok');

export function backupLevel(lastGood: string | null, lastFailed: boolean, now: Date): Omit<Check, 'id'> {
  if (!lastGood) return { level: 'bad', code: 'backupNone' };
  const hours = Math.max(0, Math.floor((now.getTime() - Date.parse(lastGood)) / 3_600_000));
  const level = above(hours, 36, 72);
  return { level: lastFailed && level === 'ok' ? 'warn' : level, code: lastFailed ? 'backupFailed' : 'backupAge', value: hours };
}

export const worst = (checks: Check[]): Level =>
  checks.some((c) => c.level === 'bad') ? 'bad' : checks.some((c) => c.level === 'warn') ? 'warn' : 'ok';
