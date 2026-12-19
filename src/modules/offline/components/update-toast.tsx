'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { toast } from '@/components/ui';

/** "A new version is ready - Reload now". The waiting worker activates only when the person agrees, so work in progress is not cut off. */
export function UpdateToast() {
  const t = useTranslations('pwa.update');
  const shown = useRef(false);
  const labels = useRef({ title: t('title'), description: t('description'), reload: t('reload') });
  labels.current = { title: t('title'), description: t('description'), reload: t('reload') };

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SW_ENABLED !== '1' || !('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading || !shown.current) return; // first install also changes the controller; only reload after an update was accepted
      reloading = true;
      window.location.reload();
    };
    const announce = (worker: ServiceWorker) => {
      if (shown.current) return;
      shown.current = true;
      toast({
        title: labels.current.title,
        description: labels.current.description,
        tone: 'info',
        duration: Infinity,
        action: { label: labels.current.reload, onClick: () => { worker.postMessage({ type: 'SKIP_WAITING' }); } },
      });
    };
    const watch = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && sw.controller) announce(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && sw.controller) announce(next);
        });
      });
    };
    let active = true;
    void sw.ready.then((reg) => { if (active) watch(reg); });
    sw.addEventListener('controllerchange', onControllerChange);
    return () => { active = false; sw.removeEventListener('controllerchange', onControllerChange); };
  }, []);

  return null;
}
