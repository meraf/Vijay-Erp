import { createElement as h } from 'react';
import { db } from '@/db/client';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { pdfT } from '@/modules/print/pdf/translate';
import type { Executor } from '@/modules/inventory/server/sql';
import { payrollStatus, type PayrollStatus } from './server/status';

/** Where the latest pay period stands, and how many of its days still wait for verification. */
const status: DashboardWidgetDef<PayrollStatus> = {
  id: 'payroll-status', titleKey: 'payroll.dashboard.title', permission: 'payroll.view', size: 'sm', order: 60,
  load: (c) => payrollStatus(db as unknown as Executor, c.timeZone),
  render: (s, c) => (!s ? h('p', { className: 'text-muted-foreground' }, pdfT(c.locale, 'payroll.noPeriods'))
    : h('div', { className: 'space-y-1' },
      h('p', { className: 'font-semibold' }, s.period),
      h('p', null, pdfT(c.locale, s.runStatus ? `payroll.runStatus.${s.runStatus}` : 'payroll.notStarted')),
      h('p', { className: s.unverified ? 'font-semibold text-warning' : 'text-muted-foreground' }, pdfT(c.locale, 'payroll.unverifiedCount', { count: s.unverified })),
      h('a', { className: 'inline-flex min-h-11 items-center font-semibold underline underline-offset-2', href: `/${c.locale}/payroll/run/${s.periodId}` }, pdfT(c.locale, 'payroll.open')))),
};

export const dashboard: DashboardWidgetDef<never>[] = [status] as unknown as DashboardWidgetDef<never>[];
