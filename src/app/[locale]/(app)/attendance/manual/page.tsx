import { ManualScreen } from '@/modules/attendance/components/ManualScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/manual', 'attendance.enter', ManualScreen);
