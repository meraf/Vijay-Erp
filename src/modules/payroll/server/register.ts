// The register of one run: a column for every component that appears in it.
import { dec } from '@/lib/decimal';
import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import type { Executor } from '@/modules/inventory/server/sql';
import { pdfT } from '@/modules/print/pdf/translate';
import type { Locale } from '@/modules/print/lib/types';
import { componentLabel, stepKey } from '../lib/outputs';
import type { Names } from '../lib/types';
import { payrollConfig } from './config';
import { finishedRun, runLines } from './outputs';

export async function registerTable(tx: Executor, runId: string, locale: Locale) {
  const run = await finishedRun(tx, runId);
  const config = await payrollConfig(tx);
  const lines = await runLines(tx, run);
  const groups = { earning: new Map<string, string>(), deduction: new Map<string, string>(), employer_contribution: new Map<string, string>() };
  const groupOf = (kind: string) => (kind === 'advance_recovery' ? 'deduction' : (kind as keyof typeof groups));
  for (const l of lines) {
    for (const s of l.steps) {
      const key = stepKey(s);
      const map = groups[groupOf(s.kind)];
      if (!map.has(key)) map.set(key, key === 'other' ? pdfT(locale, 'payslip.otherEarning') : componentLabel(key, s.names, locale, (k) => pdfT(locale, `paycomponents.${k}`)));
    }
  }
  const col = (key: string, type: ReportColumn['type'], title: string, extra: Partial<ReportColumn> = {}): ReportColumn =>
    ({ key, type, title, titleKey: 'payroll.reports.register', ...extra });
  const money = (key: string, title: string) => col(key, 'money', title, { total: true, decimals: config.places });
  const header = (name: string) => pdfT(locale, `payroll.reports.col.${name}`);
  const parts = (group: keyof typeof groups) => [...groups[group]].map(([key, title]) => money(`${group}:${key}`, title));
  const columns: ReportColumn[] = [
    col('code', 'text', header('code')), col('name', 'text', header('name')), col('department', 'text', header('department')),
    col('payableDays', 'integer', header('payableDays')),
    ...parts('earning'), money('gross', header('gross')),
    ...parts('deduction'), money('deductions', header('deductions')),
    money('net', header('net')),
    ...parts('employer_contribution'), ...(groups.employer_contribution.size ? [money('employer', header('employer'))] : []),
  ];
  const local = (names: Names | null) => names?.[locale] || names?.en || '';
  const data: ReportRow[] = lines.map((l) => {
    const row: ReportRow = { code: l.code, name: local(l.names), department: local(l.department), payableDays: l.attendance.payableDays,
      gross: l.gross, deductions: l.deductions, net: l.net, employer: l.employer };
    for (const s of l.steps) {
      const key = `${groupOf(s.kind)}:${stepKey(s)}`;
      row[key] = dec(String(row[key] ?? '0')).plus(s.amount).toString();
    }
    return row;
  });
  const filters = [
    { label: header('run'), value: run.number },
    { label: header('period'), value: `${run.periodName} (${run.from} – ${run.to})` },
    { label: header('status'), value: pdfT(locale, run.status === 'locked' ? 'payslip.statusLocked' : 'payslip.statusApproved') },
  ];
  return { run, columns, rows: data, filters };
}
