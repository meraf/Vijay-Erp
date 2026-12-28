'use client';

import { CircleHelp, Keyboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants, Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useSessionUser } from '@/modules/auth/client';
import { clientCan } from '@/modules/auth/lib/client-user';
import { readShortcut, SINGLE_KEYS_STORAGE } from '../lib/shortcuts';
import { topicForPath, visibleTopics } from '../lib/topics';
import { HelpList } from './HelpList';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TourDialog } from './TourDialog';

const TYPING = 'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"]';

/** Is the person typing, or is something already open on top of the page? */
function isBusy(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest(TYPING)) return true;
  return Boolean(document.fullscreenElement || document.querySelector('[role="dialog"], [role="alertdialog"]'));
}

/** The "?" in the top bar of every signed-in screen, with the shortcut list and the first-sign-in tour. */
export function HelpWidget() {
  const t = useTranslations('help');
  const user = useSessionUser();
  const router = useRouter();
  const path = usePathname();
  const [help, setHelp] = useState(false);
  const [keys, setKeys] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const goAt = useRef<number | null>(null);

  useEffect(() => {
    try { setEnabled(window.localStorage.getItem(SINGLE_KEYS_STORAGE) !== '1'); } catch { /* keep the default */ }
    const openKeys = () => setKeys(true);
    window.addEventListener('rebar:shortcuts', openKeys);
    return () => window.removeEventListener('rebar:shortcuts', openKeys);
  }, []);

  useEffect(() => { setHelp(false); setKeys(false); }, [path]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const result = readShortcut(e, { busy: isBusy(e.target), goAt: goAt.current, now: Date.now() });
      goAt.current = result.goAt;
      const action = result.action;
      if (!action) return;
      e.preventDefault();
      if (action.type === 'shortcuts') setKeys(true);
      else if (action.type === 'help') setHelp(true);
      else router.push(action.href);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, router]);

  if (!user) return null;
  const current = topicForPath(path, visibleTopics((p) => clientCan(user, p)))?.id ?? null;
  const change = (on: boolean) => {
    setEnabled(on);
    try { window.localStorage.setItem(SINGLE_KEYS_STORAGE, on ? '0' : '1'); } catch { /* lasts until reload */ }
  };

  return (
    <>
      <button type="button" onClick={() => setHelp(true)} aria-label={t('open')} title={t('open')}
        className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <CircleHelp className="size-5" aria-hidden="true" />
      </button>
      <Sheet open={help} onOpenChange={setHelp}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>{t('title')}</SheetTitle>
            <SheetDescription className="sr-only">{t('open')}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {help ? <HelpList current={current} /> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setHelp(false); setKeys(true); }}><Keyboard className="size-5" aria-hidden="true" />{t('shortcuts.title')}</Button>
              <Link href="/help" onClick={() => setHelp(false)} className={buttonVariants({ variant: 'ghost' })}>{t('allHelp')}</Link>
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
      <ShortcutsDialog open={keys} onOpenChange={setKeys} enabled={enabled} onEnabledChange={change} />
      <TourDialog />
    </>
  );
}
