'use client';

import { Maximize2, Minimize2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * Full screen for the gate console. With `auto` (setting `weighbridge.auto_fullscreen`) the first tap enters it,
 * because browsers refuse to go full screen without one. Hidden where the browser cannot (iPhone Safari).
 */
export function FullscreenButton({ auto = false }: { auto?: boolean }) {
  const t = useTranslations('weighbridge');
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    setSupported(Boolean(document.fullscreenEnabled));
    const sync = () => setOn(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useEffect(() => {
    if (!auto || !supported) return;
    const enter = (event: Event) => {
      // The button toggles by itself.
      if ((event.target as Element | null)?.closest?.('[data-fullscreen-toggle]')) return;
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => undefined);
    };
    document.addEventListener('click', enter, { once: true, capture: true });
    return () => document.removeEventListener('click', enter, { capture: true });
  }, [auto, supported]);

  if (!supported) return null;
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
  const Icon = on ? Minimize2 : Maximize2;
  return (
    <div className="mb-2 flex justify-end">
      <Button variant="secondary" data-fullscreen-toggle onClick={toggle}>
        <Icon className="size-5" aria-hidden="true" />
        {t(on ? 'actions.exitFullscreen' : 'actions.fullscreen')}
      </Button>
    </div>
  );
}
