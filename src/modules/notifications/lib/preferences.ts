export interface NotificationPreferences {
  mutedTypes: readonly string[];
  desktop: boolean;
  /** "HH:MM" in plant time. The range may cross midnight. */
  quietFrom?: string;
  quietTo?: string;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function isQuiet(prefs: NotificationPreferences, now: Date, timeZone: string): boolean {
  if (!prefs.quietFrom || !prefs.quietTo) return false;
  const local = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const [at, from, to] = [minutes(local), minutes(prefs.quietFrom), minutes(prefs.quietTo)];
  return from <= to ? at >= from && at < to : at >= from || at < to;
}

export const isListed = (prefs: NotificationPreferences, type: string) => !prefs.mutedTypes.includes(type);

export const showsDesktop = (prefs: NotificationPreferences, type: string, now: Date, timeZone: string) =>
  prefs.desktop && isListed(prefs, type) && !isQuiet(prefs, now, timeZone);
