import { withTx } from '@/db/client';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { StockAlertsWidget, type StockAlertsData } from './components/StockAlertsWidget';
import { stockOverview } from './server/queries';

/** Stock alerts card for everyone who may see stock (store keeper, supervisor, manager, auditor, admin, ...). */
export const dashboard: DashboardWidgetDef<StockAlertsData>[] = [
  {
    id: 'inventory-alerts',
    titleKey: 'inv.dashboard.stockTitle',
    permission: 'inventory.view',
    size: 'md',
    order: 20,
    async load() {
      const o = await withTx((tx) => stockOverview(tx, { level: 'attention', sort: 'level', dir: 'asc', page: 1, pageSize: 5 }));
      return { rows: o.rows, lowCount: o.lowCount, outCount: o.outCount };
    },
    render: (data) => <StockAlertsWidget data={data} />,
  },
];
