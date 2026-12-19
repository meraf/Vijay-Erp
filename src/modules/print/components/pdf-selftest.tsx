'use client';

import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button, Card, PageHeader, SegmentedControl, Select } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { LOCALES, type Copies, type Locale } from '../lib/types';
import { PrintButton } from './print-button';

export const SELFTEST_URL = '/api/system/pdf-selftest';

/** Diagnostic page: renders the PDF self-test document in any language with one or two copies. */
export function PdfSelfTest() {
  const t = useTranslations('print');
  const lang = useTranslations('lang');
  const user = useSessionUser();
  const [locale, setLocale] = useState<Locale>('en');
  const [copies, setCopies] = useState<Copies>(1);
  const [nonce, setNonce] = useState(0);

  const url = useMemo(() => `${SELFTEST_URL}?locale=${locale}&copies=${copies}`, [locale, copies]);
  const download = `${url}&disposition=attachment`;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <PageHeader title={t('selftest.title')} description={t('selftest.description')} />
      <Card className="flex flex-col gap-4 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('selftest.language')}
            <Select value={locale} onValueChange={(v) => setLocale(v as Locale)} options={LOCALES.map((l) => ({ value: l, label: lang(`names.${l}`) }))} aria-label={t('selftest.language')} />
          </label>
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <span id="selftest-copies">{t('selftest.copies')}</span>
            <SegmentedControl
              aria-labelledby="selftest-copies" value={String(copies)} onValueChange={(v) => setCopies(v === '2' ? 2 : 1)}
              options={[{ value: '1', label: t('selftest.oneCopy') }, { value: '2', label: t('selftest.twoCopies') }]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setNonce((n) => n + 1)}><RefreshCw className="size-5" aria-hidden />{t('selftest.reload')}</Button>
          <Button variant="secondary" asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-5" aria-hidden />{t('selftest.open')}</a></Button>
          <Button variant="secondary" asChild><a href={download}><Download className="size-5" aria-hidden />{t('selftest.download')}</a></Button>
          <PrintButton canPrint={Boolean(user)} variant="primary" title={t('selftest.title')} documentUrl={SELFTEST_URL} entityType="system" entityId="pdf-selftest" userId={user?.id ?? ''} />
        </div>
      </Card>
      <Card className="overflow-hidden p-0">
        <iframe key={`${url}-${nonce}`} src={`${url}#view=FitH`} title={t('selftest.preview')} className="h-[75vh] min-h-[420px] w-full bg-muted" />
      </Card>
      <p className="text-sm text-muted-foreground">{t('selftest.mobileHint')}</p>
    </div>
  );
}
