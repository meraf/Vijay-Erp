import { withTx } from '@/db/client';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { HeldBatchesWidget, TodayOutputWidget, type HeldBatchesData, type TodayOutputData } from './components/BatchWidgets';
import { getHeldBatches, getTodayOutput } from './server/dashboard';

/** Production cards for everyone who may see batches (production, supervisor, qc_manager, manager, auditor, admin, ...). */
export const dashboard: DashboardWidgetDef<TodayOutputData | HeldBatchesData>[] = [
  {
    id: 'batches-today-output',
    titleKey: 'batches.dashboard.todayOutput',
    permission: 'batches.view',
    size: 'md',
    order: 30,
    async load(ctx) {
      const today = await withTx((tx) => getTodayOutput({ tx, timeZone: ctx.timeZone }));
      return { today, canOpen: ctx.can('batches.view') };
    },
    render: (data) => <TodayOutputWidget data={data as TodayOutputData} />,
  },
  {
    id: 'batches-held',
    titleKey: 'batches.dashboard.onHold',
    permission: 'batches.view',
    size: 'md',
    order: 31,
    async load() {
      const h = await withTx((tx) => getHeldBatches({ tx, limit: 5 }));
      return { total: h.total, batches: h.batches.map((b) => ({ ...b, since: new Date(b.since).toISOString() })) };
    },
    render: (data) => <HeldBatchesWidget data={data as HeldBatchesData} />,
  },
];
