import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function LocaleNotFound() {
  const t = await getTranslations('shell.notFound');
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4 text-center">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('description')}</p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-touch items-center justify-center rounded-lg bg-primary px-5 py-2 font-medium text-primary-foreground"
        >
          {t('home')}
        </Link>
      </div>
    </main>
  );
}
