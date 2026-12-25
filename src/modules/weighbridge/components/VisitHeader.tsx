'use client';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { SaveStateBadge } from '@/modules/offline/client';
import { deriveStep, STEP_NUMBER, type ConsoleStep } from '../lib/flow';
import type { TransactionDetail } from '../server/detail';

const STEPS = ['start', 'arrival', 'verify', 'loading', 'departure', 'review'] as const;

/** Stepper, report number, save state and open flags, shown on every console screen. */
export function VisitHeader({ id, step, saved }: { id?: string; step?: ConsoleStep; saved?: { id: string; at: number | null } | null }) {
  const t = useTranslations('weighbridge');
  const visit = useQuery({ queryKey: ['weighbridge', id], queryFn: () => apiFetch<TransactionDetail>(`/api/weighbridge/transactions/${id}`), enabled: !!id, refetchInterval: 15_000 });
  const { refetch } = visit;
  useEffect(() => { if (id && saved?.at) void refetch(); }, [id, saved?.at, refetch]);
  const tx = visit.data;
  const pass = (kind: 'arrival' | 'departure') => {
    const found = tx?.passes.find((p) => p.kind === kind);
    return found ? { verification: found.verificationStatus } : null;
  };
  const current = STEP_NUMBER[step ?? deriveStep({ status: tx?.status ?? null, arrival: pass('arrival'), departure: pass('departure') })];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-2">
      <ol className="grid grid-cols-3 gap-1 sm:grid-cols-6">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={current === i + 1 ? 'step' : undefined} className={`rounded-md border-2 p-1 text-center text-xs ${current === i + 1 ? 'border-primary font-bold' : 'border-border opacity-70'}`}>
            {i + 1}. {t(`steps.${s}`)}
          </li>
        ))}
      </ol>
      {id && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{tx?.reportNo ?? t('pendingNumber')}</span>
          {!tx && <span>{t('pendingNumberHelp')}</span>}
          {saved && <SaveStateBadge recordId={saved.id} savedAt={saved.at} />}
        </div>
      )}
      {!!tx?.openFlags.length && (
        <ul role="alert" className="space-y-1">{tx.openFlags.map((f, i) => <li key={i} className="rounded-md border border-red-500 p-2 text-sm">{t(`flags.${f.code}`, f.params)}</li>)}</ul>
      )}
    </div>
  );
}
