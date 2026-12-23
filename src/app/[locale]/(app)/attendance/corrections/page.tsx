import { CorrectionsScreen } from '@/modules/attendance/components/CorrectionsScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/corrections', 'attendance.view', CorrectionsScreen);
