'use client';

import { useEffect } from 'react';
import { InstallPrompt } from './install-prompt';
import { UpdateToast } from './update-toast';

/** Registers the service worker (production builds only) and mounts the install prompt and update toast. */
export function PwaClient() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SW_ENABLED !== '1' || !('serviceWorker' in navigator)) return;
    const register = () => void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);
  return (
    <>
      <UpdateToast />
      <InstallPrompt />
    </>
  );
}
