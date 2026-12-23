import { ApprovalsScreen } from '@/modules/attendance/components/ApprovalsScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/approvals', 'attendance.approve', ApprovalsScreen);
