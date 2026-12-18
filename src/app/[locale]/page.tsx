import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { serverEnv } from '@/config/env';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [shell, lang] = await Promise.all([getTranslations('shell'), getTranslations('lang')]);
  const env = serverEnv();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{shell('productName')}</h1>
        <p className="mt-2 text-muted-foreground">{shell('tagline')}</p>
        <p className="mt-4 inline-flex items-center rounded-full bg-muted px-3 py-1 text-sm">{shell('status.ready')}</p>
      </header>

      <section aria-labelledby="env-title" className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 id="env-title" className="text-lg font-semibold">
          {shell('environment.title')}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">{lang('current')}</dt>
            <dd className="font-medium">{lang(`names.${locale as 'en' | 'hi' | 'am' | 'om'}`)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{shell('environment.role')}</dt>
            <dd className="font-medium">{shell(`roles.${env.APP_ROLE}`)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{shell('environment.target')}</dt>
            <dd className="font-medium">{shell(`targets.${env.BUILD_TARGET}`)}</dd>
          </div>
        </dl>
      </section>

      <nav aria-label={lang('change')} className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{lang('label')}</h2>
        <ul className="mt-4 flex flex-wrap gap-3">
          {routing.locales.map((code) => (
            <li key={code}>
              <Link
                href="/"
                locale={code}
                lang={code}
                hrefLang={code}
                aria-current={code === locale ? 'page' : undefined}
                aria-label={lang('switchTo', { name: lang(`names.${code}`) })}
                className={cn(
                  'inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg border px-4 py-2 font-medium transition-colors',
                  code === locale
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background hover:bg-muted',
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
