import type { NavItem } from '@/lib/registry-types';

/** The audit trail is the auditor's landing page (`/audit`). Collected into `nav.gen.ts`. */
export const nav: NavItem[] = [
  { id: 'audit', labelKey: 'nav.audit', href: '/audit', icon: 'ScrollText', group: 'administration', order: 30, permission: 'audit.view' },
];
