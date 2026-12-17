import { describe, expect, it } from 'vitest';
import { showsDesktop } from '../../notifications/lib/preferences';
import { composeWidgets } from './compose';
import { searchAll } from './search';

const granted = new Set(['inventory.view']);

describe('dashboard composition', () => {
  it('filters by permission, applies the saved layout and keeps new widgets', () => {
    const widgets = ['new', 'a', 'b', 'gone'].map((id) => ({ id, permission: id === 'gone' ? 'payroll.view' : 'inventory.view' }));
    const shown = composeWidgets(widgets, granted, { order: [], hidden: [] }, { order: ['b', 'a'], hidden: [] });
    expect(shown.map((w) => w.id)).toEqual(['b', 'a', 'new']);
  });
});

describe('search', () => {
  it('ranks matches, hides forbidden ones and survives a failing provider', async () => {
    const hit = (id: string, title: string, permission?: string) => ({ id, title, group: 'items', permission });
    const result = await searchAll([
      async () => [hit('1', 'Scrap rebar'), hit('2', 'Rebar 12 mm'), hit('3', 'Rebar pay', 'payroll.view')],
      async () => { throw new Error('offline'); },
    ], 'rebar', granted);
    expect(result.hits.map((h) => h.id)).toEqual(['2', '1']);
    expect(result.failed).toBe(1);
  });
});

describe('quiet hours', () => {
  it('works across midnight in plant time', () => {
    const prefs = { mutedTypes: [], desktop: true, quietFrom: '22:00', quietTo: '06:00' };
    expect(showsDesktop(prefs, 'qc', new Date('2026-12-17T18:00:00Z'), 'Asia/Kolkata')).toBe(false);
    expect(showsDesktop(prefs, 'qc', new Date('2026-12-17T06:00:00Z'), 'Asia/Kolkata')).toBe(true);
  });
});
