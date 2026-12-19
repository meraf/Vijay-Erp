import type { NavItem } from '@/lib/registry-types';

/** Diagnostics entry for the PDF self-test page (`system.diagnostics`). Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'pdf-selftest', labelKey: 'nav.pdfSelftest', href: '/system/pdf-selftest', icon: 'FileCheck', group: 'administration', order: 90, permission: 'system.diagnostics' },
];
