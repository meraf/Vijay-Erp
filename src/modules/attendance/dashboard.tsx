import { createElement as h } from 'react';
import { db } from '@/db/client';
import { Link } from '@/i18n/navigation';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { plantDate } from '@/modules/batches/lib/shifts';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';

const ex = () => db as unknown as Executor;
const figure = (value: string, href: string) =>
  h(Link, { href, className: 'flex min-h-11 items-center text-3xl font-semibold tabular-nums underline-offset-4 hover:underline' }, value);

const presentToday: DashboardWidgetDef<{ present: number; staff: number }> = {
  id: 'attendance-present', titleKey: 'attendance.dashboard.presentToday', permission: 'attendance.view', size: 'sm', order: 10,
  async load(ctx) {
    const today = plantDate(new Date(), ctx.timeZone);
    const r = await one<{ present: number; staff: number }>(ex(), sql`SELECT
      (SELECT count(DISTINCT employee_id)::int FROM attendance_punches WHERE employee_id IS NOT NULL AND approval_status <> 'rejected'
        AND (punched_at AT TIME ZONE ${ctx.timeZone})::date = ${today}::date) AS present,
      (SELECT count(*)::int FROM employees WHERE status = 'active') AS staff`);
    return r ?? { present: 0, staff: 0 };
  },
  render: (d) => figure(`${d.present} / ${d.staff}`, '/attendance'),
};

const pending: DashboardWidgetDef<number> = {
  id: 'attendance-pending', titleKey: 'attendance.dashboard.pendingApprovals', permission: 'attendance.approve', size: 'sm', order: 11,
  async load() {
    return (await one<{ n: number }>(ex(), sql`SELECT
      ((SELECT count(*) FROM attendance_punches WHERE approval_status = 'pending' AND source <> 'shift_sheet' AND employee_id IS NOT NULL)
       + (SELECT count(*) FROM shift_sheets WHERE status = 'submitted'))::int AS n`))?.n ?? 0;
  },
  render: (n) => figure(String(n), '/attendance/approvals'),
};

export const dashboard = [presentToday, pending] as unknown as DashboardWidgetDef<never>[];
