import { createElement } from 'react';
import { db } from '@/db/client';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';

const ex = () => db as unknown as Executor;
const big = (value: string) => createElement('p', { className: 'text-3xl font-semibold tabular-nums' }, value);

const passRate: DashboardWidgetDef<number | null> = {
  id: 'quality-pass-rate', titleKey: 'quality.dashboard.passRate', permission: 'quality.view', size: 'sm', order: 40,
  async load() {
    const r = await one<{ pct: number | null }>(ex(), sql`
      SELECT round(100.0 * count(*) FILTER (WHERE overall = 'pass') / NULLIF(count(*), 0))::int AS pct
      FROM qc_inspections WHERE overall <> 'pending' AND created_at >= now() - interval '30 days'`);
    return r?.pct ?? null;
  },
  render: (pct) => big(pct === null ? '–' : `${pct}%`),
};

const held: DashboardWidgetDef<number> = {
  id: 'quality-held', titleKey: 'quality.dashboard.held', permission: 'quality.view', size: 'sm', order: 41,
  async load() {
    return (await one<{ n: number }>(ex(), sql`SELECT count(*)::int AS n FROM production_batches WHERE status = 'on_hold'`))?.n ?? 0;
  },
  render: (n) => big(String(n)),
};

export const dashboard: DashboardWidgetDef<never>[] = [passRate, held] as unknown as DashboardWidgetDef<never>[];
