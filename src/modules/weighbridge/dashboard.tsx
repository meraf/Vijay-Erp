import type { DashboardWidgetDef } from '@/lib/registry-types';
import { TodayWidget, type TodayWidgetData } from './components/TodayWidget';
import { getTodaySummary } from './server/summary';

/** Vehicles and tonnes today, for everyone who may see the weighbridge. Collected into `dashboard.gen.ts`. */
export const dashboard: DashboardWidgetDef<TodayWidgetData>[] = [
  {
    id: 'weighbridge-today',
    titleKey: 'dashboard.weighbridge.title',
    permission: 'weighbridge.view',
    size: 'md',
    order: 25,
    async load(ctx) {
      const s = await getTodaySummary({ timeZone: ctx.timeZone });
      return { onSite: s.onSite, vehiclesIn: s.vehiclesIn, vehiclesOut: s.vehiclesOut, boughtKg: s.boughtKg, soldKg: s.soldKg };
    },
    render: (data) => <TodayWidget data={data} />,
  },
];
