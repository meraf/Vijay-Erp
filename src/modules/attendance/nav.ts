import type { NavItem } from '@/lib/registry-types';

const item = (id: string, key: string, href: string, icon: string, order: number, permission: string): NavItem =>
  ({ id, labelKey: `nav.${key}`, href, icon, group: 'people', order, permission });

export const nav: NavItem[] = [
  item('attendance', 'attendance', '/attendance', 'CalendarCheck', 10, 'attendance.view'),
  item('attendance-manual', 'attendanceManual', '/attendance/manual', 'Clock', 11, 'attendance.enter'),
  item('attendance-sheets', 'attendanceSheets', '/attendance/sheets', 'ClipboardList', 12, 'attendance.sheets'),
  item('attendance-approvals', 'attendanceApprovals', '/attendance/approvals', 'CheckCheck', 13, 'attendance.approve'),
  item('attendance-unmatched', 'attendanceUnmatched', '/attendance/unmatched', 'UserX', 14, 'attendance.view'),
  item('attendance-corrections', 'attendanceCorrections', '/attendance/corrections', 'PencilLine', 15, 'attendance.view'),
  item('attendance-devices', 'attendanceDevices', '/attendance/devices', 'Fingerprint', 15, 'attendance.devices'),
  item('employees', 'employees', '/people/employees', 'IdCard', 16, 'hr.employees.view'),
  item('shifts', 'shifts', '/people/shifts', 'CalendarClock', 17, 'attendance.settings'),
];
