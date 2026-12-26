'use client';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import type { StatusTone } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import type { Names, PayrollConfig, RunStatus } from '../lib/types';

export const RUN_TONE: Record<RunStatus, StatusTone> = { draft: 'warning', calculated: 'info', under_review: 'warning', approved: 'success', locked: 'neutral' };
export const PERIOD_TONE: Record<'open' | 'processing' | 'approved' | 'locked', StatusTone> = { open: 'info', processing: 'warning', approved: 'success', locked: 'neutral' };

export const usePayrollConfig = () => useQuery({ queryKey: ['payroll', 'config'], queryFn: () => apiFetch<PayrollConfig>('/api/payroll/config') });

export function useFormats(config?: PayrollConfig) {
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'UTC';
  const t = useTranslations('payroll');
  return {
    name: (names: Names | null | undefined) => names?.[locale] || names?.en || '',
    /** `signed` puts a plus before an increase, so a change never relies on colour. */
    money: (value: string | null | undefined, signed = false) => {
      if (value === null || value === undefined || value === '') return '—';
      const number = formatNumber(value, { locale, decimals: config?.places ?? 2 });
      const amount = signed && !value.startsWith('-') && /[1-9]/.test(value) ? `+${number}` : number;
      if (!config || config.currencyDisplay === 'none') return amount;
      return t('money', { currency: config.currencyDisplay === 'code' ? config.currencyCode : config.currencySymbol, amount });
    },
    /** A plain calendar date: shown in UTC so no time zone can move it to another day. */
    date: (d: string) => formatDate(`${d}T00:00:00Z`, { locale, timeZone: 'UTC' }),
    dateTime: (d: string | null) => (d ? formatDateTime(d, { locale, timeZone }) : ''),
    number: (value: string | number, decimals = 2) => formatNumber(String(value), { locale, decimals }),
  };
}

/** Turns a server or offline-queue error into a sentence, naming the employee it is about when there is one. */
export function useProblem() {
  const t = useTranslations('payroll');
  const all = useTranslations();
  return (error: unknown): string | null => {
    if (!error) return null;
    const { code = '', params = {} } = error as { code?: string; params?: Record<string, string> };
    const message = t.has(`errors.${code}`) ? t(`errors.${code}`, params) : all.has(`errors.${code}` as never) ? all(`errors.${code}` as never, params as never) : t('failed');
    return params.employee ? t('forEmployee', { employee: params.employee, message }) : message;
  };
}

export function Problem({ error }: { error: unknown }) {
  const problem = useProblem();
  return error ? <p role="alert" className="rounded-md border border-danger/40 bg-danger-soft p-3 text-danger">{problem(error)}</p> : null;
}

export function Note({ children, tone = 'warning' }: { children: React.ReactNode; tone?: 'warning' | 'info' }) {
  return <p role="status" className={`rounded-md border p-3 ${tone === 'warning' ? 'bg-warning-soft text-warning' : 'bg-accent-soft text-accent'}`}>{children}</p>;
}
