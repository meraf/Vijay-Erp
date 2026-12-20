import type { NavItem } from '@/lib/registry-types';

/** Quality group. Each entry is hidden without its permission; buttons on the pages check the write permissions themselves. */
export const nav: NavItem[] = [
  { id: 'quality-inspections', labelKey: 'nav.qualityInspections', href: '/quality/inspections', icon: 'ClipboardList', group: 'quality', order: 10, permission: 'quality.view' },
  { id: 'quality-approvals', labelKey: 'nav.qualityApprovals', href: '/quality/approvals', icon: 'ClipboardCheck', group: 'quality', order: 11, permission: 'quality.approve' },
  { id: 'quality-held', labelKey: 'nav.qualityHeld', href: '/quality/held', icon: 'PauseCircle', group: 'quality', order: 12, permission: 'quality.view' },
  { id: 'quality-certificates', labelKey: 'nav.qualityCertificates', href: '/quality/certificates', icon: 'BadgeCheck', group: 'quality', order: 13, permission: 'quality.view' },
  { id: 'quality-templates', labelKey: 'nav.qualityTemplates', href: '/quality/templates', icon: 'FlaskConical', group: 'quality', order: 14, permission: 'quality.templates' },
];
