import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { cn } from '@/lib/cn';

export interface AuthShellProps {
  locale: string;
  /** Path of the current page without language prefix, so the language switcher stays on it. */
  switchHref: string;
  title: string;
  description?: string;
  children: ReactNode;
}

/** Centered card for sign-in, setup and password change: one column from 360 px phones to wide monitors. */
export async function AuthShell({ locale, switchHref, title, description, children }: AuthShellProps) {
  const [shell, lang] = await Promise.all([getTranslations('shell'), getTranslations('lang')]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 px-4 py-6 sm:py-10">
      <header className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{shell('productName')}</p>
        <h1 className="text-balance text-2xl font-bold leading-snug sm:text-3xl">{title}</h1>
        {description ? <p className="text-balance text-base text-muted-foreground">{description}</p> : null}
      </header>
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">{children}</div>
      <nav aria-label={lang('label')}>
        <ul className="flex flex-wrap items-center justify-center gap-2">
          {routing.locales.map((code) => (
            <li key={code}>
              <Link
                href={switchHref}
                locale={code}
                lang={code}
                hrefLang={code}
                aria-current={code === locale ? 'page' : undefined}
                aria-label={lang('switchTo', { name: lang(`names.${code}`) })}
                className={cn(
                  'inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                  code === locale ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
                )}
              >
                {lang(`names.${code}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
