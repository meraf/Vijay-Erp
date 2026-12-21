import type { HeaderWidgetDef } from '@/lib/registry-types';
import { CameraHeader } from './components/CameraHeader';
export const header: HeaderWidgetDef[] = [{ id: 'cameras', order: 5, Component: CameraHeader }];
