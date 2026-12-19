import { describe, expect, it } from 'vitest';
import { computeSetup, isConfirmable, showsSetupBanner, STEP_HREF, SETUP_STEP_IDS, type SetupFacts } from './steps';

const empty: SetupFacts = {
  companyNamed: false, localizationSaved: false, printSaved: false, baseUnits: 3, customUnits: 0,
  items: { total: 0, byType: {} }, parties: { total: 0, suppliers: 0, customers: 0 }, numberFormatsChanged: 0, confirmed: [],
};

describe('computeSetup', () => {
  it('starts with nothing ticked and points at the company first', () => {
    const s = computeSetup(empty);
    expect(s.steps.map((x) => x.id)).toEqual([...SETUP_STEP_IDS]);
    expect(s.doneCount).toBe(0);
    expect(s.next).toBe('company');
    expect(s.complete).toBe(false);
  });

  it('ticks company, parties and numbering from data', () => {
    const s = computeSetup({ ...empty, companyNamed: true, parties: { total: 5, suppliers: 3, customers: 2 }, numberFormatsChanged: 1 });
    const done = Object.fromEntries(s.steps.map((x) => [x.id, x.done]));
    expect(done).toMatchObject({ company: true, parties: true, numbering: true, items: false });
    expect(s.steps.find((x) => x.id === 'parties')?.detail).toEqual({ total: 5, suppliers: 3, customers: 2 });
    expect(s.next).toBe('localization');
  });

  it('needs a raw material and a finished product for items', () => {
    expect(computeSetup({ ...empty, items: { total: 10, byType: { raw_material: 10 } } }).steps.find((x) => x.id === 'items')?.done).toBe(false);
    const ok = computeSetup({ ...empty, items: { total: 10, byType: { raw_material: 4, finished_product: 5, scrap: 1 } } });
    expect(ok.steps.find((x) => x.id === 'items')).toMatchObject({ done: true, by: 'data', detail: { total: 10, raw: 4, finished: 5 } });
  });

  it('units tick with an own unit; a confirmation covers the seeded-default steps only', () => {
    expect(computeSetup({ ...empty, customUnits: 2 }).steps.find((x) => x.id === 'units')?.by).toBe('data');
    const s = computeSetup({ ...empty, confirmed: ['units', 'numbering', 'print', 'localization', 'items', 'company'] });
    const by = Object.fromEntries(s.steps.map((x) => [x.id, x.by]));
    expect(by).toMatchObject({ units: 'confirmed', numbering: 'confirmed', print: 'confirmed', localization: 'confirmed', items: null, company: null });
    expect(isConfirmable('items')).toBe(false);
    expect(isConfirmable('print')).toBe(true);
  });

  it('data wins over a confirmation and everything done is complete', () => {
    const s = computeSetup({
      companyNamed: true, localizationSaved: true, printSaved: true, baseUnits: 3, customUnits: 1,
      items: { total: 2, byType: { raw_material: 1, finished_product: 1 } }, parties: { total: 1, suppliers: 1, customers: 0 }, numberFormatsChanged: 2, confirmed: ['units'],
    });
    expect(s.steps.find((x) => x.id === 'units')?.by).toBe('data');
    expect(s).toMatchObject({ complete: true, doneCount: 7, next: null });
  });

  it('has a deep link for every step', () => {
    for (const id of SETUP_STEP_IDS) expect(STEP_HREF[id]).toMatch(/^\//);
    expect(STEP_HREF.print).toBe('/settings?group=print');
  });
});

describe('showsSetupBanner', () => {
  it('is for admin and manager until complete', () => {
    expect(showsSetupBanner(['admin'], { complete: false })).toBe(true);
    expect(showsSetupBanner(['manager'], { complete: false })).toBe(true);
    expect(showsSetupBanner(['manager'], { complete: true })).toBe(false);
    expect(showsSetupBanner(['supervisor'], { complete: false })).toBe(false);
  });
});
