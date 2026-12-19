'use client';

import { Download, Share, SquarePlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Button, IconButton, toast } from '@/components/ui';
import { INSTALL_DISMISS_KEY, installMode, isIosDevice, isIosSafari, snoozed, type InstallMode } from '../lib/pwa-logic';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const readSnooze = () => { try { return localStorage.getItem(INSTALL_DISMISS_KEY); } catch { return null; } };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Install card: the browser's own prompt where it exists (Chrome, Edge, Android), step-by-step help in iOS Safari. */
export function InstallPrompt() {
  const t = useTranslations('pwa.install');
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<InstallMode>('none');
  const [ready, setReady] = useState(false);

  const evaluate = useCallback((e: BeforeInstallPromptEvent | null) => {
    const ua = navigator.userAgent;
    setMode(installMode({
      standalone: isStandalone(), hasPromptEvent: e !== null, ios: isIosDevice(ua, navigator.maxTouchPoints), iosSafari: isIosSafari(ua),
      snoozedNow: snoozed(readSnooze(), Date.now()),
    }));
  }, []);

  useEffect(() => {
    setReady(true);
    evaluate(null);
    const onPrompt = (e: Event) => { e.preventDefault(); const ev = e as BeforeInstallPromptEvent; setEvent(ev); evaluate(ev); };
    const onInstalled = () => { setEvent(null); setMode('none'); toast({ title: t('installed'), tone: 'success' }); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, [evaluate, t]);

  const later = () => {
    try { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); } catch { /* private mode: it simply shows again next visit */ }
    setMode('none');
  };
  const install = async () => {
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice.catch(() => null);
    setEvent(null);
    if (choice?.outcome === 'dismissed') later(); else setMode('none');
  };

  if (!ready || mode === 'none') return null;
  return (
    <section
      role="dialog"
      aria-label={t('title')}
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-xl border border-border bg-card p-4 shadow-lg lg:bottom-4 lg:left-auto lg:right-4 lg:mx-0"
    >
      <div className="flex items-start gap-3">
        <Download className="mt-1 size-6 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-base font-semibold">{mode === 'ios' ? t('iosTitle') : t('title')}</h2>
          {mode === 'ios' ? (
            <ol className="mt-2 space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2"><Share className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="break-words">{t('iosStep1')}</span></li>
              <li className="flex items-start gap-2"><SquarePlus className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="break-words">{t('iosStep2')}</span></li>
              <li className="flex items-start gap-2"><Download className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="break-words">{t('iosStep3')}</span></li>
            </ol>
          ) : (
            <p className="mt-1 break-words text-sm text-muted-foreground">{t('description')}</p>
          )}
        </div>
        <IconButton label={t('later')} icon={<X className="size-5" />} onClick={later} />
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={later}>{t('later')}</Button>
        {mode === 'prompt' ? <Button onClick={() => void install()}>{t('button')}</Button> : null}
      </div>
    </section>
  );
}
