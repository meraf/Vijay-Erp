'use client';

import { Keyboard, PlayCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { TOUR_EVENT } from '../lib/tour';

/** Buttons on the Help page; the top bar's help widget listens for both. */
export function HelpActions() {
  const t = useTranslations('help');
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}><PlayCircle className="size-5" aria-hidden="true" />{t('showTour')}</Button>
      <Button variant="outline" onClick={() => window.dispatchEvent(new Event('rebar:shortcuts'))}><Keyboard className="size-5" aria-hidden="true" />{t('shortcuts.title')}</Button>
    </div>
  );
}
