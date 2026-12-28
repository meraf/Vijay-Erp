'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, CardContent, CardHeader, CardTitle, Combobox, FormField, Select } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api/client';
import { fileNameFromDisposition } from '@/modules/print/lib/dialog-logic';
import { PrintDialog } from '@/modules/print/components/print-dialog';
import { PAYSLIPS_PER_FILE } from '../lib/outputs';
import type { Person, RunStatus } from '../lib/types';
import { Note, Problem, useFormats, usePayrollConfig } from './run-shared';

export interface OutputAccess { canPayslips?: boolean; canExport?: boolean; canBank?: boolean; userId: string }
interface BankSummary {
  templates: { id: string; name: string }[]; count: number; total: string;
  omitted: (Person & { reason: 'no_bank' | 'check_bank' | 'nothing_due' })[];
}
type Doc = { title: string; url: string; entityType: string; entityId: string; payslip: boolean };

/** Fetches a file first, so a refusal shows as a sentence on this screen instead of a page of JSON. */
async function saveFile(url: string) {
  let response: Response;
  try { response = await fetch(url, { credentials: 'same-origin' }); }
  catch { throw new ApiError('network_error'); }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: string; params?: Record<string, unknown> } } | null;
    throw new ApiError(body?.error?.code ?? 'server_error', body?.error?.params ?? {}, response.status);
  }
  const href = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = href;
  link.download = fileNameFromDisposition(response.headers.get('Content-Disposition'), 'payroll');
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/** Payslips, register, accounting and bank files of an approved or locked run. */
export function OutputsPanel({ runId, status, people, canPayslips, canExport, canBank, userId }:
  OutputAccess & { runId: string; status: RunStatus; people: Person[] }) {
  const t = useTranslations('payroll');
  const slip = useTranslations('payslip');
  const locale = useLocale();
  const f = useFormats(usePayrollConfig().data);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [layout, setLayout] = useState('');
  const download = useMutation({ mutationFn: saveFile });
  const showBank = Boolean(canExport && canBank);
  const released = status === 'approved' || status === 'locked';
  const bank = useQuery({
    queryKey: ['payroll', 'bank', runId], enabled: showBank && released,
    queryFn: () => apiFetch<BankSummary>('/api/payroll/exports/bank/summary', { query: { runId } }),
  });

  if ((!canPayslips && !canExport) || !released) return null;

  const query = `runId=${runId}&locale=${locale}`;
  const template = layout || bank.data?.templates[0]?.id || '';
  const parts = Math.ceil(people.length / PAYSLIPS_PER_FILE);
  const person = people.find((p) => p.employeeId === employeeId);
  const slips = (title: string, extra: string, entityId = runId): Doc =>
    ({ title, url: `/api/payroll/payslips?runId=${runId}${extra}`, entityType: 'payroll_run', entityId, payslip: true });
  const save = (url: string) => () => download.mutate(url);

  return (
    <Card>
      <CardHeader><CardTitle as="h2">{t('outputs.title')}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        {status === 'approved' ? <Note>{t('outputs.notLocked')}</Note> : null}
        <Problem error={download.error} />

        {canPayslips ? (
          <section className="space-y-2">
            <h3 className="font-semibold">{t('outputs.payslips')}</h3>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: parts }, (_, i) => {
                const label = parts === 1 ? t('outputs.allPayslips')
                  : t('outputs.payslipsPart', { from: i * PAYSLIPS_PER_FILE + 1, to: Math.min((i + 1) * PAYSLIPS_PER_FILE, people.length) });
                return <Button key={i} variant="secondary" onClick={() => setDoc(slips(label, `&part=${i + 1}`))}>{label}</Button>;
              })}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <FormField label={t('employee')} className="sm:w-80">
                <Combobox value={employeeId} onValueChange={(v) => setEmployeeId(v)}
                  options={people.map((p) => ({ value: p.employeeId, label: `${p.code} ${f.name(p.names)}` }))} />
              </FormField>
              <Button variant="secondary" disabled={!person}
                onClick={() => person && setDoc(slips(`${person.code} ${f.name(person.names)}`, `&employeeId=${person.employeeId}`, `${runId}:${person.employeeId}`))}>
                {t('outputs.payslip')}
              </Button>
            </div>
          </section>
        ) : null}

        {canExport ? (
          <>
            <section className="space-y-2">
              <h3 className="font-semibold">{t('outputs.register')}</h3>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={download.isPending} onClick={save(`/api/payroll/exports/register?${query}&format=xlsx`)}>{t('outputs.excel')}</Button>
                <Button variant="secondary" disabled={download.isPending} onClick={save(`/api/payroll/exports/register?${query}&format=csv`)}>{t('outputs.csv')}</Button>
                <Button variant="secondary" onClick={() => setDoc({ title: t('outputs.register'), url: `/api/payroll/exports/register?runId=${runId}&format=pdf`, entityType: 'payroll_run', entityId: runId, payslip: false })}>{t('outputs.pdf')}</Button>
              </div>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold">{t('outputs.accounting')}</h3>
              <Button variant="secondary" disabled={download.isPending} onClick={save(`/api/payroll/exports/accounting?${query}`)}>{t('outputs.download')}</Button>
            </section>
          </>
        ) : null}

        {showBank ? (
          <section className="space-y-2">
            <h3 className="font-semibold">{t('outputs.bank')}</h3>
            <Problem error={bank.error} />
            {bank.data ? (
              <>
                <p>{t('outputs.bankSummary', { count: bank.data.count, total: f.money(bank.data.total) })}</p>
                {bank.data.omitted.length ? (
                  <div>
                    <p className="font-semibold text-warning">{t('outputs.omitted')}</p>
                    <ul>{bank.data.omitted.map((o) => <li key={o.employeeId}>{o.code} {f.name(o.names)} · {t(`outputs.omittedReason.${o.reason}`)}</li>)}</ul>
                  </div>
                ) : null}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <FormField label={t('outputs.layout')} className="sm:w-80">
                    <Select value={template} onValueChange={setLayout} options={bank.data.templates.map((x) => ({ value: x.id, label: x.name }))} />
                  </FormField>
                  <Button disabled={!bank.data.count || !template || download.isPending}
                    onClick={save(`/api/payroll/exports/bank?runId=${runId}&template=${template}`)}>{t('outputs.download')}</Button>
                </div>
              </>
            ) : null}
          </section>
        ) : null}
      </CardContent>

      {doc ? (
        <PrintDialog open onOpenChange={(open) => { if (!open) setDoc(null); }} title={doc.title} documentUrl={doc.url}
          entityType={doc.entityType} entityId={doc.entityId} userId={userId}
          copyNames={doc.payslip ? [slip('copy.employee'), slip('copy.office')] : undefined} />
      ) : null}
    </Card>
  );
}
