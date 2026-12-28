'use client';

import { Moon, Monitor, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { IconButton, type IconButtonProps } from './IconButton';

export type ThemeChoice = 'light' | 'dark' | 'system';
const ORDER: ThemeChoice[] = ['light', 'dark', 'system'];
const COOKIE = 'theme';

export const nextTheme = (current: ThemeChoice): ThemeChoice => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!;
export const isDarkChoice = (choice: ThemeChoice, systemDark: boolean) => choice === 'dark' || (choice === 'system' && systemDark);

function readCookie(): ThemeChoice {
  const m = /(?:^|; )theme=([^;]+)/.exec(document.cookie);
  return m && (m[1] === 'light' || m[1] === 'dark') ? m[1] : 'system';
}

/** Cycles light -> dark -> match device. Uses the same `theme` cookie and `dark` class as the first-paint script in the layout. */
export function ThemeToggle({ variant = 'ghost', ...props }: Omit<IconButtonProps, 'label' | 'icon' | 'onClick'>) {
  const t = useTranslations('ui');
  const [choice, setChoice] = useState<ThemeChoice>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setChoice(readCookie());
    setReady(true);
    const sync = () => setChoice(readCookie());
    window.addEventListener('theme-change', sync);
    return () => window.removeEventListener('theme-change', sync);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const apply = () => document.documentElement.classList.toggle('dark', isDarkChoice(choice, Boolean(mq?.matches)));
    apply();
    if (choice !== 'system' || !mq) return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [choice, ready]);

  const choose = () => {
    const next = nextTheme(choice);
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setChoice(next);
    // There can be two toggles (top bar and account menu): tell the others.
    window.dispatchEvent(new Event('theme-change'));
  };
  const Icon = choice === 'light' ? Sun : choice === 'dark' ? Moon : Monitor;

  return <IconButton {...props} variant={variant} label={t('theme.change', { current: t(`theme.${choice}`) })} icon={<Icon className="size-5" />} onClick={choose} />;
}
