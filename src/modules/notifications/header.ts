import type { HeaderWidgetDef } from '@/lib/registry-types';
import { NotificationBell } from './components/NotificationBell';

/** Bell in the top bar of every signed-in page. Collected into `header.gen.ts`. */
export const header: HeaderWidgetDef[] = [{ id: 'notifications', order: 10, Component: NotificationBell }];
