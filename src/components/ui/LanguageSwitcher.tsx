'use client';

import { Check, Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { locales, type AppLocale } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';

export interface LanguageSwitcherProps {
  /** 'icon' is a square button (header on phones); 'full' also shows the current language name. */
  variant?: 'icon' | 'full';
  className?: string;
}

/** Changes the URL's language prefix and keeps the page and its query string. Names are written in their own language. */
export function LanguageSwitcher({ variant = 'full', className }: LanguageSwitcherProps) {
  const t = useTranslations('lang');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const choose = (next: AppLocale) => {
    setOpen(false);
    if (next === locale) return;
    const search = typeof window === 'undefined' ? '' : window.location.search;
    router.replace(`${pathname}${search}`, { locale: next });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" aria-label={t('change')} title={t('change')} className={cn(variant === 'icon' ? 'min-w-control px-0' : 'gap-2', className)}>
          <Languages aria-hidden="true" className="size-5" />
          {variant === 'full' ? <span lang={locale}>{t(`names.${locale}`)}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1">
        <ul aria-label={t('label')} className="flex flex-col">
          {locales.map((code) => (
            <li key={code}>
              <button
                type="button"
                lang={code}
                aria-current={code === locale ? 'true' : undefined}
                aria-label={code === locale ? `${t(`names.${code}`)} — ${t('current')}` : t('switchTo', { name: t(`names.${code}`) })}
                onClick={() => choose(code)}
                className="flex min-h-touch w-full items-center justify-between gap-3 rounded-md px-3 text-start text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{t(`names.${code}`)}</span>
                {code === locale ? <Check aria-hidden="true" className="size-5 text-primary" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
