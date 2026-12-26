import { View } from '@react-pdf/renderer';
import { formatDate, formatNumber } from '@/lib/format';
import { useRender, useT } from '@/modules/print/pdf/context';
import { PdfDocument } from '@/modules/print/pdf/PdfDocument';
import { PdfKeyValueGrid } from '@/modules/print/pdf/PdfKeyValueGrid';
import { PdfPage } from '@/modules/print/pdf/PdfPage';
import { PdfSection } from '@/modules/print/pdf/PdfSection';
import { PdfSignatureBlock } from '@/modules/print/pdf/PdfSignatureBlock';
import { PdfTable } from '@/modules/print/pdf/PdfTable';
import { PdfTitle } from '@/modules/print/pdf/PdfTitle';
import { ScriptText } from '@/modules/print/pdf/ScriptText';
import { color, size } from '@/modules/print/pdf/theme';
import { componentLabel, splitSteps, type OutputStep } from '../lib/outputs';
import type { Names, PayrollConfig } from '../lib/types';
import type { FinishedRun, SlipLine } from '../server/outputs';

export interface PayslipDocumentProps { run: FinishedRun; slips: SlipLine[]; config: PayrollConfig }

/** One employee per page (more if the lines need it), in the language of the print options. */
export function PayslipDocument({ run, slips, config }: PayslipDocumentProps) {
  const t = useT();
  const { locale } = useRender();
  const local = (names: Names | null) => names?.[locale] || names?.en || '';
  const date = (d: string) => formatDate(`${d}T00:00:00Z`, { locale, timeZone: 'UTC' });
  const number = (v: string | number, decimals = config.places) => formatNumber(String(v), { locale, decimals });
  const money = (v: string) => (config.currencyDisplay === 'none' ? number(v)
    : t('payslip.money', { currency: config.currencyDisplay === 'code' ? config.currencyCode : config.currencySymbol, amount: number(v) }));
  const shipped = (key: string) => t(`paycomponents.${key}`);
  const label = (s: OutputStep) => {
    const key = s.adjusts ?? s.key;
    const name = key === 'other' ? t('payslip.otherEarning') : componentLabel(key, s.names, locale, shipped);
    return s.adjusts ? t('payslip.adjustment', { component: name, reason: s.reason ?? '' }) : name;
  };
  const table = (steps: OutputStep[], totalLabel: string, total: string) => (
    <PdfTable
      columns={[{ key: 'component', header: t('payslip.component'), weight: 7 }, { key: 'amount', header: t('payslip.amount'), align: 'right', weight: 3 }]}
      rows={steps.map((s) => ({ component: label(s), amount: money(s.amount) }))}
      totals={{ component: totalLabel, amount: money(total) }}
    />
  );
  const hours = (minutes: number) => formatNumber(String(Math.round((minutes / 60) * 100) / 100), { locale });

  return (
    <PdfDocument title={t('payslip.title')}>
      {slips.map((s) => {
        const parts = splitSteps(s.steps);
        const a = s.attendance;
        const counts = [['presentDays', a.present], ['leaveDays', a.leave], ['holidays', a.holiday], ['weeklyOffs', a.weeklyOff], ['absentDays', a.absent]] as const;
        return (
          <PdfPage key={s.lineId}>
            <PdfTitle title={t('payslip.title')} subtitle={t('payslip.periodRange', { name: run.periodName, from: date(run.from), to: date(run.to) })} />
            <PdfKeyValueGrid columns={3} items={[
              { label: t('payslip.employee'), value: local(s.names) },
              { label: t('payslip.code'), value: s.code },
              { label: t('payslip.department'), value: local(s.department) },
              { label: t('payslip.designation'), value: local(s.designation) },
              { label: t('payslip.runNumber'), value: run.number },
              { label: t('payslip.status'), value: t(run.status === 'locked' ? 'payslip.statusLocked' : 'payslip.statusApproved') },
            ]} />
            <PdfSection title={t('payslip.attendance')}>
              <PdfKeyValueGrid columns={4} items={[
                { label: t('payslip.payableDays'), value: number(a.payableDays, 0) },
                { label: t('payslip.periodDays'), value: number(a.periodDays, 0) },
                ...counts.filter(([, v]) => v !== undefined).map(([k, v]) => ({ label: t(`payslip.${k}`), value: number(v!, 0) })),
                { label: t('payslip.regularHours'), value: hours(a.regular) },
                { label: t('payslip.overtimeHours'), value: hours(a.overtime) },
                { label: t('payslip.nightHours'), value: hours(a.night) },
                ...(s.leftOut ? [{ label: t('payslip.leftOutDays'), value: number(s.leftOut, 0) }] : []),
              ]} />
            </PdfSection>
            <PdfSection title={t('payslip.earnings')}>{table(parts.earnings, t('payslip.gross'), s.gross)}</PdfSection>
            <PdfSection title={t('payslip.deductions')}>{table(parts.deductions, t('payslip.totalDeductions'), s.deductions)}</PdfSection>
            <View wrap={false} style={{ marginTop: 9, borderWidth: 1.2, borderColor: color.ink, padding: 6, flexDirection: 'row' }}>
              <View style={{ flex: 1 }}><ScriptText style={{ fontSize: size.section, fontWeight: 700 }}>{shipped('net_pay')}</ScriptText></View>
              <ScriptText style={{ fontSize: size.title, fontWeight: 700 }}>{money(s.net)}</ScriptText>
            </View>
            {parts.employer.length ? <PdfSection title={t('payslip.employerContributions')}>{table(parts.employer, t('payslip.total'), s.employer)}</PdfSection> : null}
            <View style={{ marginTop: 7 }}><ScriptText>{t('payslip.advanceBalance', { amount: money(s.advanceBalance) })}</ScriptText></View>
            <PdfSignatureBlock signers={[{ role: t('payslip.employee'), name: local(s.names) }, { role: t('payslip.approvedBy'), name: run.approvedBy ?? '' }]} />
          </PdfPage>
        );
      })}
    </PdfDocument>
  );
}
