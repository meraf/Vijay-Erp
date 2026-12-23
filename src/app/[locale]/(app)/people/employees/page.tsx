import { EmployeesScreen } from '@/modules/attendance/components/EmployeesScreen';
import { guardedPage } from '@/modules/attendance/components/guarded-page';

export const dynamic = 'force-dynamic';
export default guardedPage('/people/employees', 'hr.employees.view', EmployeesScreen);
