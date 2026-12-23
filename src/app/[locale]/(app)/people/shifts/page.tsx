import { ShiftsScreen } from '@/modules/attendance/components/ShiftsScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/people/shifts', 'attendance.settings', ShiftsScreen);
