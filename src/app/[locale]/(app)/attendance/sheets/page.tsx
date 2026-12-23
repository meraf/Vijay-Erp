import { SheetsScreen } from '@/modules/attendance/components/SheetsScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/sheets', 'attendance.view', SheetsScreen);
