import type { HeaderWidgetDef } from '@/lib/registry-types';
import { SyncStatusChip } from './components/sync-status-chip';

/** Connection, waiting and failed items in the top bar of every signed-in page. Collected into `header.gen.ts`. */
export const header: HeaderWidgetDef[] = [{ id: 'sync-status', order: 5, Component: SyncStatusChip }];
