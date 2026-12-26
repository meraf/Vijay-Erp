import type { NavItem } from '@/lib/registry-types';

const item = (id: string, key: string, order: number, permission: string): NavItem =>
  ({ id: `payroll-${id}`, labelKey: `nav.${key}`, href: `/payroll/${id}`, icon: 'ClipboardList', group: 'people', order, permission });

export const nav: NavItem[] = [
  item('periods', 'payPeriods', 15, 'payroll.view'),
  item('history', 'payHistory', 16, 'payroll.view'),
  item('adjustments', 'payAdjustments', 17, 'payroll.view'),
  item('rules', 'payRules', 20, 'payroll.view'),
  item('profiles', 'payProfiles', 21, 'payroll.profiles'),
  item('advances', 'payAdvances', 22, 'payroll.advances'),
];
