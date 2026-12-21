import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { serverEnv } from '@/config/env';
import { db } from '@/db/client';
import { routing } from '@/i18n/routing';
import { clientIp, rateLimit } from '@/lib/api/rate-limit';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { localizedName } from '@/modules/masterdata/lib/names';
import { verifyCertificateToken, type VerifyResult } from '@/modules/quality/server/certificates';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Props = { params: Promise<{ locale: string; token: string }> };
type Verdict = 'valid' | 'superseded' | 'revoked' | 'altered' | 'notFound' | 'busy' | 'unavailable';

const TONES: Record<Verdict, string> = {
  valid: 'border-green-700 bg-green-50 text-green-900 dark:border-green-500 dark:bg-green-950 dark:text-green-100',
  superseded: 'border-amber-700 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-100',
  busy: 'border-amber-700 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-100',
  unavailable: 'border-amber-700 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-100',
  revoked: 'border-red-700 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950 dark:text-red-100',
  altered: 'border-red-700 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950 dark:text-red-100',
  notFound: 'border-red-700 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950 dark:text-red-100',
};

async function lookup(token: string): Promise<{ verdict: Verdict; result?: VerifyResult }> {
  try {
    // Same bucket as GET /api/verify/[token], so both doors share one limit per address.
    const limit = await rateLimit(db, { key: `verify|${clientIp(await headers())}`, limit: 30, windowSeconds: 60 });
    if (!limit.allowed) return { verdict: 'busy' };
    const result = await verifyCertificateToken(db, token);
    if (!result.found) return { verdict: 'notFound' };
    if (result.authenticity === 'altered') return { verdict: 'altered', result };
    return { verdict: result.status ?? 'notFound', result };
  } catch (error) {
    console.error('certificate verification failed', error);
    return { verdict: 'unavailable' };
  }
}

/** Public: opened by scanning the QR code on a printed certificate. No session, no internal data. */
export default async function VerifyPage({ params }: Props) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'quality.verify' });
  const { verdict, result } = await lookup(token);
  const name = (names: VerifyResult['product'] | null) => (names ? localizedName({ names }, locale) : '');

  // An altered record carries only its number and version.
  const rows: [string, string][] = result ? ([
    ['number', result.number ?? ''],
    ['version', result.version ? String(result.version) : ''],
    ['issuedOn', result.issuedAt ? formatDate(result.issuedAt, { locale, timeZone: serverEnv().DEFAULT_TIMEZONE }) : ''],
    ['customer', name(result.customer ?? null)],
    ['order', result.orderRef ?? ''],
    ['product', name(result.product ?? null)],
    ['grade', result.grade ?? ''],
    ['heat', result.heatNumber ?? ''],
    ['batch', result.batchNo ?? ''],
    ['bundles', result.bundlesCovered ?? ''],
  ] as [string, string][]).filter(([, value]) => value !== '') : [];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 p-4 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm text-muted-foreground">{name(result?.company ?? null)}</p>
          <h1 className="text-xl font-semibold">{t('title')}</h1>
        </div>
        <LanguageSwitcher />
      </header>
      <section role="status" className={cn('rounded-lg border-2 p-4', TONES[verdict])}>
        <h2 className="text-lg font-bold">{t(`verdict.${verdict}.title`)}</h2>
        <p className="mt-1 text-sm">{t(`verdict.${verdict}.text`)}</p>
        {verdict === 'superseded' && result?.currentVersion ? <p className="mt-2 text-sm font-medium">{t('currentVersion', { version: result.currentVersion })}</p> : null}
        {result?.newerToken ? <a className="mt-2 inline-flex min-h-11 items-center font-medium underline" href={`/${locale}/verify/${result.newerToken}`}>{t('openNewer')}</a> : null}
        {result?.revokedReason ? <p className="mt-2 break-words text-sm font-medium">{t('reason', { reason: result.revokedReason })}</p> : null}
      </section>
      {rows.length > 0 ? (
        <dl className="divide-y rounded-lg border">
          {rows.map(([key, value]) => (
            <div key={key} className="grid grid-cols-1 gap-1 p-3 sm:grid-cols-[12rem_1fr]">
              <dt className="text-sm text-muted-foreground">{t(`field.${key}`)}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {result ? <p className="text-xs text-muted-foreground">{t('compare')}</p> : null}
      {result?.keyFingerprint ? (
        <p className="text-xs text-muted-foreground">
          {t('fingerprint')} <span className="break-all">{result.keyFingerprint}</span>{' '}
          {/* A JSON route, not a page, so <Link> is wrong here. A new tab keeps the certificate result open. */}
          <a className="underline" href="/.well-known/certificate-key" target="_blank" rel="noopener noreferrer">{t('publicKey')}</a>
        </p>
      ) : null}
    </main>
  );
}
