import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP_TOPICS, searchTopics, topicForPath, visibleTopics } from './topics';
import { CHORD_MS, readShortcut, SHORTCUTS } from './shortcuts';
import { TOUR_ROLES, tourSteps } from './tour';

const LOCALES = ['en', 'hi', 'am', 'om'];
const load = (locale: string, name: string) => JSON.parse(readFileSync(`messages/${locale}/${name}.json`, 'utf8'));
const at = (data: Record<string, unknown>, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], data);

describe('help topics', () => {
  it('shows only what the permissions allow', () => {
    expect(visibleTopics(() => false).map((t) => t.id)).toEqual(['start', 'saveStates', 'offline', 'notifications', 'shortcuts']);
    const stores = visibleTopics((p) => p === 'inventory.view').map((t) => t.id);
    expect(stores).toContain('stock');
    expect(stores).not.toContain('gate');
    expect(stores).not.toContain('payroll');
  });

  it('opens the closest topic for a screen', () => {
    const all = visibleTopics(() => true);
    const id = (path: string) => topicForPath(path, all)?.id ?? null;
    expect(id('/weighbridge/gate/abc')).toBe('gate');
    expect(id('/weighbridge/transactions/abc/review')).toBe('visits');
    expect(id('/batches/trace')).toBe('trace');
    expect(id('/batches/abc/issue')).toBe('batches');
    expect(id('/attendance/approvals')).toBe('attendanceApprove');
    expect(id('/payroll/run/abc')).toBe('payroll');
    expect(id('/nowhere')).toBeNull();
    // A person without the permission falls back to the wider screen's guide.
    expect(topicForPath('/weighbridge/gate', visibleTopics((p) => p === 'weighbridge.view'))?.id).toBe('visits');
  });

  it('has a guide for every menu entry', async () => {
    const { navEntries } = await import('@/generated/nav.gen');
    const all = visibleTopics(() => true);
    expect(navEntries.filter((n) => !topicForPath(n.href, all)).map((n) => n.href)).toEqual([]);
  });

  it('finds topics by every word, in any script', () => {
    const items = [{ title: 'Printing 1 or 2 copies', body: 'driver copy' }, { title: 'कैमरा', body: 'तार जाँचें' }];
    expect(searchTopics(items, 'COPY driver')).toHaveLength(1);
    expect(searchTopics(items, 'तार')[0]!.title).toBe('कैमरा');
    expect(searchTopics(items, 'camera billet')).toHaveLength(0);
    expect(searchTopics(items, '  ')).toHaveLength(2);
  });

  it.each(LOCALES)('has all help and tour text in %s', (locale) => {
    const help = load(locale, 'help');
    const tour = load(locale, 'tour');
    for (const { id } of HELP_TOPICS) expect(help.topics[id]?.title && help.topics[id]?.body, id).toBeTruthy();
    for (const { id } of SHORTCUTS) expect(help.shortcuts[id], id).toBeTruthy();
    for (const base of tourSteps(TOUR_ROLES).concat(TOUR_ROLES.map((r) => `roles.${r}`))) {
      expect(at(tour, `${base}.title`), base).toBeTruthy();
      expect(at(tour, `${base}.body`), base).toBeTruthy();
    }
  });
});

describe('keyboard shortcuts', () => {
  const idle = { busy: false, goAt: null, now: 1000 };
  it('opens the list, help and pages', () => {
    expect(readShortcut({ key: '?' }, idle).action).toEqual({ type: 'shortcuts' });
    expect(readShortcut({ key: 'H' }, idle).action).toEqual({ type: 'help' });
    const g = readShortcut({ key: 'g' }, idle);
    expect(g).toEqual({ action: null, goAt: 1000 });
    expect(readShortcut({ key: 'n' }, { ...idle, goAt: g.goAt, now: 1200 }).action).toEqual({ type: 'go', href: '/notifications' });
    expect(readShortcut({ key: 'n' }, { ...idle, goAt: g.goAt, now: 1001 + CHORD_MS }).action).toBeNull();
  });
  it('stays quiet while typing and with modifiers', () => {
    expect(readShortcut({ key: '?' }, { ...idle, busy: true }).action).toBeNull();
    for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }, { defaultPrevented: true }]) {
      expect(readShortcut({ key: 'h', ...extra }, idle).action).toBeNull();
    }
  });
});

describe('first-login tour', () => {
  it('adds a card per role between the shared ones', () => {
    expect(tourSteps([])).toEqual(['steps.welcome', 'steps.search', 'steps.saving', 'steps.alerts', 'steps.help']);
    expect(tourSteps(['weighbridge_operator'])[1]).toBe('roles.weighbridge_operator');
    expect(tourSteps(['hr', 'admin', 'custom_role']).slice(1, 3)).toEqual(['roles.admin', 'roles.hr']);
  });
});
