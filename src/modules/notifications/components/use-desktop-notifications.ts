'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';
import { freshRows } from '../lib/desktop';
import { safeLink } from '../lib/notification-view';
import { showsDesktop } from '../lib/preferences';
import { useNotificationText } from './NotificationItem';
import { fetchLatest, fetchPreferences, notificationKeys, POLL_MS } from './notification-client';

export type DesktopState = NotificationPermission | 'unsupported';
export const desktopPermission = (): DesktopState =>
  (typeof window === 'undefined' || !('Notification' in window) ? 'unsupported' : Notification.permission);

/** Android browsers only allow pop-ups through the service worker; desktop browsers without one use the page. */
export async function showDesktop(title: string, body: string, url: string | null, tag: string): Promise<boolean> {
  if (desktopPermission() !== 'granted') return false;
  const options: NotificationOptions = { body, tag, icon: '/icons/icon-192.png', data: { url } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active) {
      await registration.showNotification(title, options);
      return true;
    }
    const popup = new Notification(title, options);
    popup.onclick = () => {
      window.focus();
      if (url) window.location.assign(url);
      popup.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Mounted once, in the bell: pops up new alerts while the app is open (also in a hidden tab), honouring quiet hours. */
export function useDesktopNotifications(): void {
  const locale = useLocale();
  const text = useNotificationText();
  const loaded = useQuery({ queryKey: notificationKeys.preferences, queryFn: fetchPreferences, retry: false, staleTime: 60_000 });
  const wanted = loaded.data?.preferences.desktop === true && desktopPermission() === 'granted';
  const latest = useQuery({ queryKey: notificationKeys.desktop, queryFn: fetchLatest, enabled: wanted, refetchInterval: POLL_MS, refetchIntervalInBackground: true, retry: false });
  const seen = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (!wanted) { seen.current = null; return; }
    if (!latest.data || !loaded.data) return;
    const result = freshRows(seen.current, latest.data.rows);
    seen.current = result.seen;
    for (const n of result.show) {
      if (!showsDesktop(loaded.data.preferences, n.titleKey, new Date(), loaded.data.timeZone)) continue;
      const { title, body } = text(n);
      const link = safeLink(n.link);
      void showDesktop(title, body, link ? `/${locale}${link}` : null, n.id);
    }
    // `text` is a new function on every render; only new data may raise a pop-up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest.data, wanted]);
}
