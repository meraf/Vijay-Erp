'use client';

import { useTranslations } from 'next-intl';
import { StatusPill } from '@/components/ui';
import type { CertificateStatus } from '../lib/certificate';
import { ageParts, ageTone, certificateTone, inspectionTone, limitParts, overallTone } from '../lib/screen-logic';
import type { Comparison, InspectionStatus, Overall } from '../lib/types';

export function InspectionStatusPill({ status }: { status: InspectionStatus }) {
  const t = useTranslations('quality.status');
  return <StatusPill tone={inspectionTone(status)}>{t(status)}</StatusPill>;
}
export function OverallPill({ overall }: { overall: Overall }) {
  const t = useTranslations('quality.overall');
  return <StatusPill tone={overallTone(overall)}>{t(overall)}</StatusPill>;
}
export function CertificateStatusPill({ status }: { status: CertificateStatus }) {
  const t = useTranslations('qc.certificates.status');
  return <StatusPill tone={certificateTone(status)}>{t(status)}</StatusPill>;
}
/** Ageing of a hold: "2 d 5 h", coloured after 24 and 72 hours. */
export function AgePill({ hours }: { hours: number }) {
  const t = useTranslations('qc.held');
  const { days, hours: h } = ageParts(hours);
  return <StatusPill tone={ageTone(hours)}>{t('age', { days, hours: h })}</StatusPill>;
}

/** The requirement of a parameter line in the reader's language: "at least 500 MPa", "0.01 - 0.24 %", "reported only". */
export function LimitText({ p }: { p: { comparison: Comparison; limitMin: string | null; limitMax: string | null; expectedText: string | null; unit: string | null } }) {
  const t = useTranslations('qc.limit');
  const { kind, min, max, text } = limitParts(p);
  const unit = p.unit ?? '';
  if (kind === 'min') return <>{t('min', { value: min ?? '', unit })}</>;
  if (kind === 'max') return <>{t('max', { value: max ?? '', unit })}</>;
  if (kind === 'range') return <>{t('range', { min: min ?? '', max: max ?? '', unit })}</>;
  if (kind === 'equals') return <>{text ? t('equalsText', { value: text }) : t('equals', { value: min ?? '', unit })}</>;
  return <>{t('reported')}</>;
}
