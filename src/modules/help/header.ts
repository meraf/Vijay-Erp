import type { HeaderWidgetDef } from '@/lib/registry-types';
import { HelpWidget } from './components/HelpWidget';

/** "?" on every signed-in screen. Collected into `header.gen.ts`. */
export const header: HeaderWidgetDef[] = [{ id: 'help', order: 11, Component: HelpWidget }];
