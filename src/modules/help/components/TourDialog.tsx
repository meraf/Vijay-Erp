'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { TOUR_EVENT, tourKey, tourSteps } from '../lib/tour';

const read = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const write = (key: string) => { try { window.localStorage.setItem(key, '1'); } catch { /* private mode: the server still remembers */ } };

/**
 * Offered once at the first sign-in (remembered on the server, and on this device for when the server cannot be
 * reached), and again on request from the Help page. Closing it in any way counts as seen.
 */
export function TourDialog() {
  const t = useTranslations('tour');
  const user = useSessionUser();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (!userId || read(tourKey(userId))) return;
    let live = true;
    apiFetch<{ seen: boolean }>('/api/help/tour')
      .then(({ seen }) => {
        if (!live) return;
        if (seen) write(tourKey(userId));
        else setOpen(true);
      })
      .catch(() => undefined); // Offline: offer it another time.
    return () => { live = false; };
  }, [userId]);

  useEffect(() => {
    const restart = () => { setStep(0); setOpen(true); };
    window.addEventListener(TOUR_EVENT, restart);
    return () => window.removeEventListener(TOUR_EVENT, restart);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    if (!userId) return;
    write(tourKey(userId));
    void apiFetch('/api/help/tour', { method: 'POST', body: {}, mutationId: true }).catch(() => undefined);
  }, [userId]);

  if (!user) return null;
  const steps = tourSteps(user.roles);
  const index = Math.min(step, steps.length - 1);
  const base = steps[index]!;
  const last = index === steps.length - 1;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <p className="text-sm text-muted-foreground" aria-live="polite">{t('progress', { number: index + 1, total: steps.length })}</p>
          <DialogTitle>{t(`${base}.title` as never)}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ul className="space-y-2 break-words leading-relaxed">
            {(t(`${base}.body` as never) as string).split('\n').map((line) => <li key={line}>{line}</li>)}
          </ul>
        </DialogBody>
        <DialogFooter>
          {last ? null : <Button variant="ghost" className="sm:me-auto" onClick={close}>{t('skip')}</Button>}
          {index > 0 ? <Button variant="outline" onClick={() => setStep(index - 1)}>{t('back')}</Button> : null}
          <Button onClick={() => (last ? close() : setStep(index + 1))}>{last ? t('finish') : t('next')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
