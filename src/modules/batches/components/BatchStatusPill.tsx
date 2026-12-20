'use client';

import { useTranslations } from 'next-intl';
import { StatusPill } from '@/components/ui';
import { statusTone } from '../lib/screen-logic';
import type { BatchStatus } from '../lib/types';

export function BatchStatusPill({ status }: { status: BatchStatus }) {
  const t = useTranslations('batches.status');
  return <StatusPill tone={statusTone(status)}>{t(status)}</StatusPill>;
}
