import { createElement } from 'react';
import { db } from '@/db/client';
import type { DashboardContext, DashboardWidgetDef } from '@/lib/registry-types';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import type { SQL } from 'drizzle-orm';

const today = (c: DashboardContext) => new Intl.DateTimeFormat('en-CA', { timeZone: c.timeZone }).format(new Date());
const count = (id: string, key: string, permission: string, order: number, query: (c: DashboardContext) => SQL): DashboardWidgetDef<number> => ({
  id, titleKey: `dashboard.widgets.${key}`, permission, size: 'sm', order,
  load: async (c) => (await one<{ n: number }>(db as unknown as Executor, query(c)))?.n ?? 0,
  render: (n) => createElement('p', { className: 'text-3xl font-semibold tabular-nums' }, String(n)),
});

export const dashboard = [
  count('quality-certificates', 'certificates', 'quality.view', 42, () => sql`SELECT count(*)::int AS n FROM certificates WHERE status = 'valid' AND issued_at >= now() - interval '30 days'`),
  count('attendance-present', 'present', 'attendance.view', 50, (c) => sql`SELECT count(*)::int AS n FROM attendance_days WHERE work_date = ${today(c)}::date AND status IN ('present','incomplete')`),
  count('attendance-unverified', 'unverified', 'attendance.approve', 51, (c) => sql`SELECT count(*)::int AS n FROM attendance_days WHERE NOT verified AND work_date < ${today(c)}::date`),
] as unknown as DashboardWidgetDef<never>[];
