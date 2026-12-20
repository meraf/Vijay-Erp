'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { InspectionDetail } from '../lib/types';
import { versionTag } from '../lib/screen-logic';
import { CertificateStatusPill } from './QcShared';
import type { CertificateListRow } from './qc-client';
import { useQcDate } from './use-qc';

/** Decisions taken on a failed inspection and the certificates issued from an approved one. */
export function InspectionDecisions({ detail }: { detail: { inspection: InspectionDetail; certificates: CertificateListRow[] } }) {
  const t = useTranslations('qc.entry');
  const td = useTranslations('quality.decision');
  const when = useQcDate();
  const { inspection, certificates } = detail;
  if (inspection.decisions.length === 0 && certificates.length === 0) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {inspection.decisions.length ? (
        <section className="rounded-xl border border-border p-3" aria-label={t('decisions')}>
          <h3 className="mb-2 font-semibold">{t('decisions')}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {inspection.decisions.map((d) => <li key={d.id} className="break-words"><span className="font-medium">{td(d.decision)}</span> · {when(d.decidedAt)}<br />{d.reason}</li>)}
          </ul>
        </section>
      ) : null}
      {certificates.length ? (
        <section className="rounded-xl border border-border p-3" aria-label={t('certificates')}>
          <h3 className="mb-2 font-semibold">{t('certificates')}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {certificates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2"><Link className="font-mono underline" href={`/quality/certificates?search=${encodeURIComponent(c.number)}`}>{c.number} {versionTag(c.version)}</Link><CertificateStatusPill status={c.status} /></li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
