/** Help topics in reading order. A topic without a permission is shown to everyone. */
export const HELP_TOPICS = [
  { id: 'start' },
  { id: 'weighbridge', permission: 'weighbridge.view' },
  { id: 'stock', permission: 'inventory.view' },
  { id: 'batches', permission: 'batches.view' },
  { id: 'quality', permission: 'quality.view' },
  { id: 'attendance', permission: 'attendance.view' },
  { id: 'payroll', permission: 'payroll.view' },
  { id: 'reports', permission: 'reports.view' },
] as const;

export function visibleTopics(allowed: (permission: string) => boolean) {
  return HELP_TOPICS.filter((topic) => !('permission' in topic) || allowed(topic.permission));
}
