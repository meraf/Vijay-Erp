import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { worst, type Level } from '@/modules/system/lib/health';
import { systemChecks } from '@/modules/system/server';
import { recentErrors } from '@/modules/system/server/log';

export const dynamic = 'force-dynamic';

const tone: Record<Level, string> = { ok: 'border-l-green-600', warn: 'border-l-amber-500', bad: 'border-l-red-600', off: 'border-l-gray-400' };
const button = 'inline-flex min-h-11 items-center rounded-md border px-4';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/system', permission: 'system.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const t = await getTranslations('system');
  const checks = await systemChecks();
  const errors = await recentErrors().catch(() => []);
  const overall = worst(checks);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p role="status" className={`border-l-8 py-2 pl-3 text-lg font-medium ${tone[overall]}`}>{t(`overall.${overall}`)}</p>
      <ul className="divide-y rounded-md border">
        {checks.map((c) => (
          <li key={c.id} className={`border-l-8 p-3 ${tone[c.level]}`}>
            <div className="flex flex-wrap justify-between gap-2 font-medium">
              <span>{t(`check.${c.id}`)}</span>
              <span>{t(`level.${c.level}`)}</span>
            </div>
            <p className="text-sm opacity-80">{t(`detail.${c.code}`, { value: c.value ?? 0 })}</p>
          </li>
        ))}
      </ul>
      <h2 className="text-lg font-semibold">{t('errors')}</h2>
      {errors.length === 0 ? <p>{t('noErrors')}</p> : (
        <ul className="divide-y rounded-md border text-sm">
          {errors.map((e) => (
            <li key={e.id} className="break-words p-3">
              <p className="opacity-80">{e.at.slice(0, 19)} · {e.source}</p>
              <p>{e.message}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm opacity-80">{t('version', { version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? process.env.npm_package_version ?? '-' })}</p>
      <div className="flex flex-wrap gap-2">
        <a className={button} href="">{t('refresh')}</a>
        <a className={button} href="/api/system/pdf-selftest" target="_blank" rel="noopener noreferrer">{t('pdfTest')}</a>
        <Link className={button} href="/system/pdf-selftest">{t('pdfPage')}</Link>
        <Link className={button} href="/system/ocr-lab">{t('ocrLab')}</Link>
        <a className={button} href="/api/system/diagnostics" download>{t('diagnostics')}</a>
      </div>
    </div>
  );
}
