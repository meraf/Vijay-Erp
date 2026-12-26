import type { Executor } from '@/modules/inventory/server/sql';
import { pdfT } from '@/modules/print/pdf/translate';
import type { Locale } from '@/modules/print/lib/types';
import { csvField, guardFormula } from '@/modules/reports/csv';
import { componentLabel, journal, stepKey } from '../lib/outputs';
import type { Names } from '../lib/types';
import { payrollConfig } from './config';
import { finishedRun, runLines } from './outputs';

const COLUMNS = ['run', 'from', 'to', 'department', 'account', 'description', 'debit', 'credit'] as const;

/** The accounting file: one balanced journal of the run, by department and component. */
export async function accountingCsv(tx: Executor, runId: string, locale: Locale) {
  const run = await finishedRun(tx, runId);
  const config = await payrollConfig(tx);
  const lines = await runLines(tx, run);
  const local = (names: Names | null) => names?.[locale] || names?.en || pdfT(locale, 'payslip.accounting.noDepartment');
  const names = new Map(lines.flatMap((l) => l.steps.map((s) => [stepKey(s), s.names] as const)));
  const entries = journal(lines.map((l) => ({ department: local(l.department), steps: l.steps, net: l.net })), config.places);
  const describe = (key: string, kind: string) => {
    const name = key === 'other' ? pdfT(locale, 'payslip.otherEarning') : componentLabel(key, names.get(key), locale, (k) => pdfT(locale, `paycomponents.${k}`));
    return kind === 'employer_payable' ? pdfT(locale, 'payslip.accounting.payable', { component: name }) : name;
  };
  const text = (value: string) => csvField(guardFormula(value));
  const out = [COLUMNS.map((c) => text(pdfT(locale, `payslip.accounting.${c}`))).join(',')];
  for (const e of entries) {
    out.push([text(run.number), run.from, run.to, text(e.department), text(e.kind === 'employer_payable' ? `${e.key}_payable` : e.key), text(describe(e.key, e.kind)), e.debit, e.credit].join(','));
  }
  return { run, count: entries.length, csv: `\uFEFF${out.join('\r\n')}\r\n` };
}
