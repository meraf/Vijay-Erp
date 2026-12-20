import type { NavItem } from '@/lib/registry-types';

/** Production group. Every entry needs `batches.view`; buttons on the pages check the write permissions themselves. */
export const nav: NavItem[] = [
  { id: 'batches-register', labelKey: 'nav.batches', href: '/batches', icon: 'Layers', group: 'production', order: 10, permission: 'batches.view' },
  { id: 'batches-trace', labelKey: 'nav.batchesTrace', href: '/batches/trace', icon: 'GitBranch', group: 'production', order: 11, permission: 'batches.trace' },
];
