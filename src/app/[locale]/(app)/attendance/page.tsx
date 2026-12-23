import { DayBoard } from '@/modules/attendance/components/DayBoard';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance', 'attendance.view', DayBoard);
