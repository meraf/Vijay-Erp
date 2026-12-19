'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from '@/i18n/navigation';

/**
 * On every client-side route change: moves focus to the main landmark (so keyboard and screen-reader users start at
 * the top of the new page, not in the menu) and announces the page name in a polite live region.
 */
export function RouteAnnouncer({ label }: { label: string }) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const first = useRef(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById('main')?.focus({ preventScroll: true });
    setMessage(t('route.opened', { page: label }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- announce on navigation only, not when the label text changes
  }, [pathname]);
  return <p aria-live="polite" role="status" className="sr-only">{message}</p>;
}
