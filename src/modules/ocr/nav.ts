import type { NavItem } from '@/lib/registry-types';

export const nav: NavItem[] = [
  { id: 'ocr-lab', labelKey: 'ocr.nav', href: '/system/ocr-lab', icon: 'ScanText', group: 'administration', order: 91, permission: 'ocr.diagnostics' },
];
