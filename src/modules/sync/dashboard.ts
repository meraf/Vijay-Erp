import { createElement as h } from 'react';
import { db } from '@/db/client';
import type { DashboardWidgetDef } from '@/lib/registry-types';
import { pdfT } from '@/modules/print/pdf/translate';
import { readCounts, readOverview, serverRole } from './server/status';

interface Tile { plant: boolean; at: string | null; records: number; files: number; failed: number; conflicts: number; error: boolean }

const tile: DashboardWidgetDef<Tile> = {
  id: 'sync-head-office', titleKey: 'sync_admin.title', permission: 'sync.view', size: 'sm', order: 90,
  async load() {
    const [counts, overview] = [await readCounts(db), await readOverview(db)];
    const plant = serverRole() === 'site';
    return {
      plant, at: plant ? overview.status.lastSyncedAt : counts.lastReceived, records: overview.status.pending,
      files: counts.filesWaiting, failed: counts.filesFailed, conflicts: counts.openConflicts, error: overview.status.headOffice === 'error',
    };
  },
  render(d, c) {
    const t = (key: string, params?: Record<string, string | number>) => pdfT(c.locale, `sync_admin.tile.${key}`, params);
    const time = d.at ? new Intl.DateTimeFormat(c.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: c.timeZone }).format(new Date(d.at)) : t('never');
    const warn = (on: boolean) => (on ? 'font-semibold text-warning' : 'text-muted-foreground');
    return h('div', { className: 'space-y-1' },
      h('p', { className: 'font-semibold' }, t(d.plant ? 'synced' : 'received', { time })),
      d.plant && h('p', { className: warn(d.error) }, t('records', { n: d.records })),
      d.plant && h('p', { className: warn(d.failed > 0) }, t('files', { n: d.files, failed: d.failed })),
      h('p', { className: warn(d.conflicts > 0) }, t('conflicts', { n: d.conflicts })),
      h('a', { className: 'inline-flex min-h-11 items-center font-semibold underline underline-offset-2', href: `/${c.locale}/sync` }, t('open')));
  },
};

export const dashboard: DashboardWidgetDef<never>[] = [tile] as unknown as DashboardWidgetDef<never>[];
