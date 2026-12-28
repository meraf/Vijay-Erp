/**
 * Help topics in reading order. Text is `help.topics.<id>.{title,body}`; the body has one step per line.
 * `permission` / `anyOf` limit a topic to the people who can do the work; `routes` are the screens whose "?" opens it.
 */
export interface HelpTopic {
  id: string;
  permission?: string;
  anyOf?: readonly string[];
  routes?: readonly string[];
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  { id: 'start', routes: ['/help'] },
  { id: 'saveStates', routes: ['/sync/outbox'] },
  { id: 'offline' },
  { id: 'gate', permission: 'weighbridge.operate', routes: ['/weighbridge/gate'] },
  { id: 'cameraLost', anyOf: ['weighbridge.operate', 'cameras.configure'] },
  { id: 'printing', permission: 'print.use' },
  { id: 'visits', permission: 'weighbridge.view', routes: ['/weighbridge', '/weighbridge/on-site', '/weighbridge/transactions', '/weighbridge/history'] },
  { id: 'vehicles', permission: 'weighbridge.view', routes: ['/weighbridge/vehicles', '/weighbridge/drivers'] },
  { id: 'integrity', permission: 'weighbridge.integrity', routes: ['/weighbridge/integrity'] },
  { id: 'cameras', permission: 'cameras.view', routes: ['/cameras'] },
  { id: 'stock', permission: 'inventory.view', routes: ['/inventory'] },
  { id: 'stockMove', anyOf: ['inventory.receive', 'inventory.dispatch'], routes: ['/inventory/receive', '/inventory/dispatch'] },
  { id: 'stockCheck', anyOf: ['inventory.count', 'inventory.adjust'], routes: ['/inventory/counts', '/inventory/adjust'] },
  { id: 'batches', permission: 'batches.view', routes: ['/batches'] },
  { id: 'trace', permission: 'batches.trace', routes: ['/batches/trace'] },
  { id: 'quality', permission: 'quality.view', routes: ['/quality', '/quality/inspections', '/quality/held'] },
  { id: 'qualityApprove', anyOf: ['quality.approve', 'quality.decide', 'quality.templates'], routes: ['/quality/approvals', '/quality/templates'] },
  { id: 'certificates', permission: 'quality.view', routes: ['/quality/certificates'] },
  { id: 'attendance', permission: 'attendance.view', routes: ['/attendance'] },
  { id: 'attendanceApprove', permission: 'attendance.approve', routes: ['/attendance/approvals'] },
  { id: 'people', anyOf: ['hr.employees.view', 'attendance.settings', 'attendance.devices'], routes: ['/people', '/attendance/devices'] },
  { id: 'paySetup', anyOf: ['payroll.view', 'payroll.profiles', 'payroll.advances'], routes: ['/payroll/rules', '/payroll/profiles', '/payroll/advances'] },
  { id: 'payroll', permission: 'payroll.view', routes: ['/payroll'] },
  { id: 'masterdata', permission: 'masterdata.view', routes: ['/masterdata'] },
  { id: 'reports', permission: 'reports.view', routes: ['/reports'] },
  { id: 'dashboard', permission: 'dashboard.view', routes: ['/dashboard'] },
  { id: 'users', anyOf: ['users.view', 'roles.view', 'audit.view'], routes: ['/admin', '/audit'] },
  { id: 'settings', permission: 'settings.view', routes: ['/settings', '/setup-assistant'] },
  { id: 'system', anyOf: ['system.view', 'system.backup', 'sync.view'], routes: ['/system', '/sync'] },
  { id: 'notifications', routes: ['/notifications'] },
  { id: 'shortcuts' },
];

export function visibleTopics(allowed: (permission: string) => boolean): HelpTopic[] {
  return HELP_TOPICS.filter((t) => (!t.permission || allowed(t.permission)) && (!t.anyOf || t.anyOf.some(allowed)));
}

/** The topic for a path without its language prefix: the longest matching screen, or null. */
export function topicForPath(path: string, topics: readonly HelpTopic[]): HelpTopic | null {
  let best: HelpTopic | null = null;
  let length = 0;
  for (const topic of topics) {
    for (const route of topic.routes ?? []) {
      if ((path === route || path.startsWith(`${route}/`)) && route.length > length) { best = topic; length = route.length; }
    }
  }
  return best;
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase();

/** Every word of the query must appear in the title or the text. An empty query keeps everything. */
export function searchTopics<T extends { title: string; body: string }>(items: readonly T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const text = fold(`${item.title} ${item.body}`);
    return words.every((w) => text.includes(w));
  });
}
