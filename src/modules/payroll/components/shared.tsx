'use client';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';

export const field = 'min-h-11 w-full rounded-md border bg-transparent px-3';
export const button = 'min-h-11 rounded-md border px-4 font-semibold disabled:opacity-50';

export function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return <label className="block text-sm">{label}<input className={field} type={type} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}
export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block text-sm">{label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v} className="text-black">{l}</option>)}</select>
    </label>
  );
}
export function Failure({ error }: { error: unknown }) {
  const t = useTranslations('payroll');
  if (!error) return null;
  const code = error instanceof ApiError || (typeof error === 'object' && 'code' in error) ? String((error as { code: unknown }).code) : '';
  return <p role="alert" className="text-red-600 dark:text-red-400">{t.has(`errors.${code}`) ? t(`errors.${code}`) : t('failed')}</p>;
}
