import { getPrintOptions } from '@/modules/company/server/print-options';
import type { Executor } from '@/modules/inventory/server/sql';
import { pdfT } from '@/modules/print/pdf/translate';
import { LOCALES, type Copies, type Locale, type PaperSize } from '@/modules/print/lib/types';
import { renderPdf } from '@/modules/print/server/render';
import { PayrollError } from '../lib/engine';
import type { Names } from '../lib/types';
import { PayslipDocument } from '../pdf/PayslipDocument';
import { payrollConfig } from './config';
import { finishedRun, runLines } from './outputs';

/** PDF layout is slow on long documents, so a bulk file holds at most this many payslips; larger runs come in parts. */
export const PAYSLIPS_PER_FILE = 100;

export interface PayslipRequest { runId: string; employeeId?: string; part?: number; locale: Locale; copies?: Copies; paper?: PaperSize }

/** Payslips say "employee" and "office" copy, not the weighbridge's labels. */
const copyNames = (which: 'employee' | 'office'): Names => Object.fromEntries(LOCALES.map((l) => [l, pdfT(l, `payslip.copy.${which}`)])) as Names;

export async function renderPayslips(tx: Executor, q: PayslipRequest, now: Date) {
  const run = await finishedRun(tx, q.runId);
  const all = await runLines(tx, run, q.employeeId);
  const part = q.part ?? 1;
  const slips = q.employeeId ? all : all.slice((part - 1) * PAYSLIPS_PER_FILE, part * PAYSLIPS_PER_FILE);
  if (!slips.length) throw Object.assign(new PayrollError('payslip_not_found'), { status: 404 });
  const config = await payrollConfig(tx);
  const options = await getPrintOptions(q.locale, {
    documentNumber: run.number, generatedAt: now, copyLabels: [copyNames('employee'), copyNames('office')],
    ...(q.copies ? { copies: q.copies } : {}), ...(q.paper ? { paper: q.paper } : {}),
  }, tx);
  const pdf = await renderPdf(<PayslipDocument run={run} slips={slips} config={config} />, options);
  return { pdf, run, slips, copies: options.copies ?? 1, fileName: q.employeeId ? `payslip-${run.number}-${slips[0]!.code}` : `payslips-${run.number}-${part}` };
}
