import { readFileSync } from 'node:fs';
import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';
import { allocateExplicit, allocateFifo } from './lib/allocate';
import { effectiveMinLevel, lowStockTransition, stockLevel } from './lib/alerts';
import { canTransition, countDrift, countVariance, summarizeCount, varianceKind } from './lib/count';
import { checkNegativeStock } from './lib/policy';
import { postMovementSchema } from './lib/schema';
import { InventoryError } from './lib/types';
import { toBaseQuantity } from './lib/units';

const kg = { code: 'kg', dimension: 'mass' as const, factor: '1.000000000000' };
const tonne = { code: 't', dimension: 'mass' as const, factor: '1000.000000000000' };
const metre = { code: 'm', dimension: 'length' as const, factor: '1.000000000000' };
const pcs = { code: 'pcs', dimension: 'count' as const, factor: '1.000000000000' };
const bundle = { code: 'bundle', dimension: 'count' as const, factor: null };
const rules = { allowedUnits: [] as string[] };
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as InventoryError).code; } return null; };

describe('base unit conversion', () => {
  it('converts tonnes to kilograms', () => expect(toBaseQuantity('2.5', tonne, kg, rules)).toEqual({ qtyBase: '2500.000', enteredQty: '2.500' }));
  it('converts metres to kg with the item weight per metre', () => expect(toBaseQuantity('12', metre, kg, { ...rules, kgPerMetre: '0.888' }).qtyBase).toBe('10.656'));
  it('converts bundles of pieces to kg', () => expect(toBaseQuantity('2', bundle, kg, { ...rules, bundlePieces: 100, kgPerPiece: '10.4' }).qtyBase).toBe('2080.000'));
  it('converts pieces to metres through weight', () => expect(toBaseQuantity('3', pcs, metre, { ...rules, kgPerMetre: '1', kgPerPiece: '12' }).qtyBase).toBe('36.000'));
  it('reports a missing conversion', () => expect(code(() => toBaseQuantity('1', metre, kg, rules))).toBe('no_conversion'));
  it('rejects a unit the item does not allow', () => expect(code(() => toBaseQuantity('1', tonne, kg, { allowedUnits: ['kg'] }))).toBe('unit_not_allowed'));
  it('rejects zero, negative and over-precise quantities', () => {
    expect(code(() => toBaseQuantity('0', kg, kg, rules))).toBe('invalid_input');
    expect(code(() => toBaseQuantity('-1', kg, kg, rules))).toBe('invalid_input');
    expect(code(() => toBaseQuantity('1.0001', kg, kg, rules))).toBe('too_many_decimals');
  });
  it('rejects a quantity that rounds to nothing in the base unit', () => expect(code(() => toBaseQuantity('0.0004', { ...tonne, code: 't' }, kg, rules))).toBe('too_many_decimals'));
  it('rejects tiny quantities that round to zero', () => expect(code(() => toBaseQuantity('0.001', { code: 'g', dimension: 'mass', factor: '0.001' }, kg, rules))).toBe('quantity_too_small'));
});

describe('FIFO lot allocation', () => {
  const lots = [
    { id: 'b', lotNo: 'LOT-2', receivedAt: '2026-02-01T00:00:00Z', remaining: '40.000' },
    { id: 'a', lotNo: 'LOT-1', receivedAt: '2026-01-01T00:00:00Z', remaining: '60.000' },
    { id: 'c', lotNo: 'LOT-3', receivedAt: '2026-03-01T00:00:00Z', remaining: '0.000' },
  ];
  it('takes from the oldest lot first and skips empty lots', () => expect(allocateFifo(lots, '80')).toEqual({ allocations: [{ lotId: 'a', quantity: '60.000' }, { lotId: 'b', quantity: '20.000' }], unallocated: '0.000' }));
  it('stops inside the first lot when it is enough', () => expect(allocateFifo(lots, '10').allocations).toEqual([{ lotId: 'a', quantity: '10.000' }]));
  it('returns what the lots cannot cover', () => expect(allocateFifo(lots, '130').unallocated).toBe('30.000'));
  it('breaks ties on lot number so the order is repeatable', () => {
    const tie = [{ id: '2', lotNo: 'B', receivedAt: '2026-01-01T00:00:00Z', remaining: '5' }, { id: '1', lotNo: 'A', receivedAt: '2026-01-01T00:00:00Z', remaining: '5' }];
    expect(allocateFifo(tie, '5').allocations[0]!.lotId).toBe('1');
  });
  it('accepts explicit picks that add up and rejects the rest', () => {
    expect(allocateExplicit(lots, [{ lotId: 'b', quantity: '30' }, { lotId: 'a', quantity: '20' }], '50')).toHaveLength(2);
    expect(code(() => allocateExplicit(lots, [{ lotId: 'b', quantity: '30' }], '50'))).toBe('picks_mismatch');
    expect(code(() => allocateExplicit(lots, [{ lotId: 'b', quantity: '41' }], '41'))).toBe('lot_insufficient');
    expect(code(() => allocateExplicit(lots, [{ lotId: 'zzz', quantity: '1' }], '1'))).toBe('lot_not_found');
    expect(code(() => allocateExplicit(lots, [{ lotId: 'b', quantity: '25' }, { lotId: 'b', quantity: '25' }], '50'))).toBe('lot_insufficient');
  });
});

describe('negative stock policy', () => {
  it.each([
    ['deny', '10', '5', 'ok'], ['deny', '10', '10', 'ok'], ['deny', '10', '10.001', 'deny'],
    ['warn', '10', '11', 'warn'], ['allow', '10', '11', 'ok'], ['allow', '-5', '1', 'ok'], ['deny', '-5', '1', 'deny'],
  ] as const)('%s with %s on hand and %s requested -> %s', (policy, onHand, qty, outcome) => expect(checkNegativeStock(policy, onHand, qty).outcome).toBe(outcome));
  it('reports the balance after the movement', () => expect(checkNegativeStock('warn', '10', '11.5').balanceAfter).toBe('-1.500'));
});

describe('stock count maths', () => {
  it('variance is counted minus frozen quantity', () => {
    expect(countVariance('100.000', '97.250')).toBe('-2.750');
    expect(countVariance('0.000', '3')).toBe('3.000');
    expect(varianceKind('3.000')).toBe('over');
    expect(varianceKind('-0.001')).toBe('short');
    expect(varianceKind('0.000')).toBe('match');
  });
  it('drift is how far the balance moved since the freeze', () => expect(countDrift('100', '90')).toBe('-10.000'));
  it('summarises progress', () => {
    const s = summarizeCount([{ snapshotQty: '10', countedQty: '12' }, { snapshotQty: '10', countedQty: '10' }, { snapshotQty: '10', countedQty: '9' }, { snapshotQty: '10', countedQty: null }]);
    expect(s).toMatchObject({ total: 4, counted: 3, over: 1, match: 1, short: 1, complete: false });
    expect(summarizeCount([]).complete).toBe(false);
  });
  it('allows only the defined status changes', () => {
    expect(canTransition('draft', 'counting')).toBe(true);
    expect(canTransition('review', 'counting')).toBe(true);
    expect(canTransition('counting', 'approved')).toBe(false);
    expect(canTransition('approved', 'cancelled')).toBe(false);
    expect(canTransition('cancelled', 'counting')).toBe(false);
  });
});

describe('low-stock rules', () => {
  const on = { minLevel: '50', isActive: true };
  it('picks the item rule, then the item minimum, then the default rule', () => {
    expect(effectiveMinLevel({ rule: on, itemMin: '20', defaultRule: { minLevel: '5', isActive: true } })).toBe('50');
    expect(effectiveMinLevel({ rule: null, itemMin: '20', defaultRule: { minLevel: '5', isActive: true } })).toBe('20');
    expect(effectiveMinLevel({ rule: null, itemMin: null, defaultRule: { minLevel: '5', isActive: true } })).toBe('5');
    expect(effectiveMinLevel({ rule: null, itemMin: null, defaultRule: { minLevel: '5', isActive: false } })).toBeNull();
  });
  it('an inactive item rule mutes the item', () => expect(effectiveMinLevel({ rule: { minLevel: '50', isActive: false }, itemMin: '20', defaultRule: null })).toBeNull());
  it('a breach starts below the minimum and ends at it', () => {
    expect(lowStockTransition('9', '10', false)).toBe('enter');
    expect(lowStockTransition('9', '10', true)).toBe('none');
    expect(lowStockTransition('10', '10', true)).toBe('clear');
    expect(lowStockTransition('10', '10', false)).toBe('none');
    expect(lowStockTransition('0', null, false)).toBe('none');
  });
  it('stock levels', () => {
    expect(stockLevel('0', '5')).toBe('out');
    expect(stockLevel('4', '5')).toBe('low');
    expect(stockLevel('5', '5')).toBe('ok');
    expect(stockLevel('1', null)).toBe('ok');
  });
});

describe('movement input schema', () => {
  const base = { kind: 'receipt', itemId: '0198f5c0-1234-7abc-8def-0123456789ab', quantity: '10' };
  it('accepts a minimal receipt', () => expect(postMovementSchema.safeParse(base).success).toBe(true));
  it('rejects bad quantities and kinds', () => {
    for (const quantity of ['', '-1', '1e3', '1,5', '0.0001', 'abc']) expect(postMovementSchema.safeParse({ ...base, quantity }).success, quantity).toBe(false);
    expect(postMovementSchema.safeParse({ ...base, kind: 'reversal' }).success).toBe(false);
  });
});

type Tree = { [key: string]: string | Tree };
const load = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${ns}.json`, import.meta.url), 'utf8')) as Tree;
const flatten = (tree: Tree, prefix = ''): [string, string][] => Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v]] : flatten(v, `${prefix}${k}.`)));
const script: Record<string, RegExp> = { hi: /\p{Script=Devanagari}/u, am: /\p{Script=Ethiopic}/u };
const params = { name: 'N', onHand: '1', min: '2', unit: 'kg', available: '1', requested: '2', status: 'S' };

describe.each(['inventory', 'stock_counts', 'stock_reasons'])('%s messages', (ns) => {
  const english = new Map(flatten(load('en', ns)));
  it.each(['hi', 'am', 'om'])('%s has the English keys, is translated and parses', (locale) => {
    const entries = flatten(load(locale, ns));
    expect(entries.map(([k]) => k)).toEqual([...english.keys()]);
    for (const [key, text] of entries) {
      expect(text.trim(), key).not.toBe('');
      expect(text, key).not.toBe(english.get(key));
      if (script[locale]) expect(text, key).toMatch(script[locale]!);
      expect(String(new IntlMessageFormat(text, locale === 'om' ? 'en' : locale).format(params)), key).not.toMatch(/[{}]/);
    }
  });
  it('every English placeholder is kept in every language', () => {
    for (const locale of ['hi', 'am', 'om']) {
      const other = new Map(flatten(load(locale, ns)));
      for (const [key, text] of english) expect([...(other.get(key) ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), `${locale}:${key}`).toEqual([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort());
    }
  });
});

describe('error codes are all translated', () => {
  it('every InventoryError code used in the code base has a message', () => {
    const used = new Set<string>();
    for (const file of ['lib/allocate.ts', 'lib/units.ts', 'server/ledger.ts', 'server/counts.ts', 'server/dispatch-guard.ts', 'server/context.ts']) {
      for (const m of readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').matchAll(/InventoryError\('([a-z_]+)'/g)) used.add(m[1]!);
    }
    const errors = new Set(flatten(load('en', 'inventory')).filter(([k]) => k.startsWith('errors.')).map(([k]) => k.slice(7)));
    expect([...used].filter((c) => !errors.has(c))).toEqual([]);
  });
});
