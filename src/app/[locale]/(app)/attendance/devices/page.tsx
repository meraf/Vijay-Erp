import { DevicesScreen } from '@/modules/attendance/components/DevicesScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/attendance/devices', 'attendance.devices', DevicesScreen);
