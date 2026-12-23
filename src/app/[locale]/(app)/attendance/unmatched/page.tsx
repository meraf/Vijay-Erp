import { UnmatchedScreen } from '@/modules/attendance/components/UnmatchedScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/unmatched', 'attendance.view', UnmatchedScreen);
