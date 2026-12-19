'use client';

import { useEffect } from 'react';
import { useConfirm } from '@/components/ui';

/**
 * While `dirty`: the browser asks before closing or reloading the tab, and an in-app link click asks first
 * (the confirm dialog's answer decides whether the navigation goes on).
 */
export function useUnsavedGuard(dirty: boolean, text: { title: string; description: string; confirmLabel: string }) {
  const confirm = useConfirm();
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      void confirm({ title: text.title, description: text.description, confirmLabel: text.confirmLabel, tone: 'danger' }).then((ok) => {
        if (ok) window.location.assign(url.pathname + url.search + url.hash);
      });
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty, confirm, text.title, text.description, text.confirmLabel]);
}
