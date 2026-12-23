'use client';

import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui';
import { PunchForm } from './PunchForm';

export function ManualScreen() {
  const t = useTranslations('attendance.manual');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <PunchForm />
    </div>
  );
}
