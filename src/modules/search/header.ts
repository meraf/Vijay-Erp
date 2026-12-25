import type { HeaderWidgetDef } from '@/lib/registry-types';
import { CommandPalette } from './components/CommandPalette';

export const header: HeaderWidgetDef[] = [{ id: 'search', order: 1, Component: CommandPalette }];
