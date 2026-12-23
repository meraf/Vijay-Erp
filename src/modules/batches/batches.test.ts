import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isValidContextTemplate, renderContextNumber, sanitizeContextValue } from '@/modules/numbering/lib/context-tokens';
import { validateCustomValues, validateFieldDefs } from './lib/custom-fields';
import { parseLabelCode, validateLabelSize, batchQrPayload, bundleQrPayload } from './lib/label';
import { allocateWeights, lossKg, planBundles, sumQty, toKg, yieldPercent } from './lib/maths';
import { localParts, resolveShift, validateShifts } from './lib/shifts';
import { KNOWN_SOURCE_TYPES, resolveSourceLink } from './lib/source-links';
import { buildBatchFlow, buildBatchTree, buildLotTree } from './lib/trace-graph';
import type { BatchTrace, LotTrace, TraceLot } from './lib/trace-types';
import { allowedTargets, checkTransition, deriveDispatchStatus, TRANSITIONS } from './lib/transitions';
import { BATCH_STATUSES, BatchError, type ShiftDef } from './lib/types';
import { buildZpl, escapeZplField, mmToDots, toAscii, type ZplLabelInput } from './lib/zpl';

const user = { source: 'user' as const, canOverride: false };
const manager = { source: 'user' as const, canOverride: true, reason: 'Tensile test repeated' };

describe('status transitions', () => {
  it('has no duplicate pairs and every status can be reached', () => {
    const pairs = TRANSITIONS.map((t) => `${t.from}>${t.to}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const status of BATCH_STATUSES) expect(TRANSITIONS.some((t) => t.to === status) || status === 'draft').toBe(true);
  });
  it('lets the work flow without special permission', () => {
    expect(checkTransition('draft', 'in_production', user).ok).toBe(true);
    expect(checkTransition('in_production', 'awaiting_qc', user).ok).toBe(true);
  });
  it('rejects illegal moves', () => {
    expect(checkTransition('draft', 'released', manager)).toEqual({ ok: false, code: 'illegal_transition' });
    expect(checkTransition('dispatched', 'in_production', { source: 'system', canOverride: true })).toEqual({ ok: false, code: 'illegal_transition' });
    expect(checkTransition('released', 'released', manager)).toEqual({ ok: false, code: 'illegal_transition' });
  });
  it('needs the override permission and a reason for quality decisions made by a person', () => {
    expect(checkTransition('awaiting_qc', 'released', user)).toEqual({ ok: false, code: 'override_required' });
    expect(checkTransition('awaiting_qc', 'released', { ...manager, reason: ' ' })).toEqual({ ok: false, code: 'reason_required' });
    expect(checkTransition('awaiting_qc', 'released', manager).ok).toBe(true);
    expect(checkTransition('released', 'on_hold', manager).ok).toBe(true);
  });
  it('lets the system (quality module) hold and release without a reason', () => {
    expect(checkTransition('awaiting_qc', 'on_hold', { source: 'system', canOverride: false }).ok).toBe(true);
    expect(checkTransition('awaiting_qc', 'released', { source: 'system', canOverride: false }).ok).toBe(true);
  });
  it('keeps dispatch statuses for the system only', () => {
    expect(checkTransition('released', 'dispatched', manager)).toEqual({ ok: false, code: 'system_only' });
    expect(checkTransition('released', 'partially_dispatched', { source: 'system', canOverride: false }).ok).toBe(true);
  });
  it('lists what a person may choose', () => {
    expect(allowedTargets('in_production', user)).toEqual(['awaiting_qc']);
    expect(allowedTargets('released', { source: 'user', canOverride: true }).sort()).toEqual(['on_hold', 'rejected']);
  });
  it('derives the status of shipped batches', () => {
    expect(deriveDispatchStatus('0', '500.000')).toBe('released');
    expect(deriveDispatchStatus('200.000', '300.000')).toBe('partially_dispatched');
    expect(deriveDispatchStatus('500.000', '0.000')).toBe('dispatched');
  });
});

describe('consumption, output and bundle maths', () => {
  it('adds and converts exactly', () => {
    expect(sumQty(['0.1', '0.2', '1000.001'])).toBe('1000.301');
    expect(toKg('2.5', '1000')).toBe('2500.000');
    expect(toKg('5', null)).toBeNull();
  });
  it('computes yield and loss', () => {
    expect(yieldPercent('9650.000', '10000.000')).toBe('96.50');
    expect(yieldPercent('1', '0')).toBeNull();
    expect(lossKg('10000.000', '9650.000')).toBe('350.000');
  });
  it('allocates weights that add up exactly', () => {
    const weights = allocateWeights('1000.000', [3, 3, 1]);
    expect(weights).toEqual(['428.571', '428.571', '142.858']);
    expect(sumQty(weights)).toBe('1000.000');
  });
  it('generates N bundles of X pieces with a smaller last bundle', () => {
    const specs = planBundles({ mode: 'generate', count: 3, piecesPerBundle: 100, lengthM: '12' }, { pieces: 320, weightKg: '3200.000' });
    expect(specs.map((s) => s.pieces)).toEqual([100, 100, 100, 20]);
    expect(sumQty(specs.map((s) => s.weightKg))).toBe('3200.000');
    expect(specs.every((s) => s.lengthM === '12.000')).toBe(true);
  });
  it('rejects a generator plan that holds more pieces than the output', () => {
    expect(() => planBundles({ mode: 'generate', count: 4, piecesPerBundle: 100 }, { pieces: 320, weightKg: '10.000' })).toThrow(BatchError);
  });
  it('accepts a manual list that matches, and uses the product length by default', () => {
    const specs = planBundles({ mode: 'manual', bundles: [{ pieces: 60, weightKg: '600.000' }, { pieces: 40, weightKg: '400.000' }] }, { pieces: 100, weightKg: '1000.000' }, '12.000');
    expect(specs.map((s) => [s.pieces, s.weightKg, s.lengthM])).toEqual([[60, '600.000', '12.000'], [40, '400.000', '12.000']]);
  });
  it('refuses manual lists that do not add up', () => {
    const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as BatchError).code; } return null; };
    expect(code(() => planBundles({ mode: 'manual', bundles: [{ pieces: 60 }, { pieces: 30 }] }, { pieces: 100, weightKg: '1000.000' }))).toBe('bundle_pieces_mismatch');
    expect(code(() => planBundles({ mode: 'manual', bundles: [{ pieces: 60, weightKg: '600' }, { pieces: 40, weightKg: '399' }] }, { pieces: 100, weightKg: '1000.000' }))).toBe('bundle_weight_mismatch');
    expect(code(() => planBundles({ mode: 'manual', bundles: [{ pieces: 60, weightKg: '600' }, { pieces: 40 }] }, { pieces: 100, weightKg: '1000.000' }))).toBe('bundle_plan_invalid');
    expect(code(() => planBundles({ mode: 'manual', bundles: [] }, { pieces: 100, weightKg: '1000.000' }))).toBe('bundle_plan_invalid');
  });
});

describe('shifts', () => {
  const shifts: ShiftDef[] = [
    { key: 'A', names: { en: 'Morning' }, start: '06:00', end: '14:00' },
    { key: 'B', names: { en: 'Afternoon' }, start: '14:00', end: '22:00' },
    { key: 'C', names: { en: 'Night' }, start: '22:00', end: '06:00' },
  ];
  const tz = 'Africa/Addis_Ababa'; // UTC+3
  it('finds the shift and the business date', () => {
    expect(resolveShift(shifts, new Date('2026-03-15T08:00:00Z'), tz)).toEqual({ key: 'A', businessDate: '2026-03-15' }); // 11:00 local
    expect(resolveShift(shifts, new Date('2026-03-15T19:30:00Z'), tz)).toEqual({ key: 'C', businessDate: '2026-03-15' }); // 22:30 local
    expect(resolveShift(shifts, new Date('2026-03-15T22:30:00Z'), tz)).toEqual({ key: 'C', businessDate: '2026-03-15' }); // 01:30 next day belongs to the day the night shift started
    expect(localParts(new Date('2026-03-15T22:30:00Z'), tz).date).toBe('2026-03-16');
  });
  it('returns null outside every shift', () => {
    expect(resolveShift([shifts[0]!], new Date('2026-03-15T20:00:00Z'), tz)).toBeNull();
  });
  it('validates definitions', () => {
    expect(validateShifts(shifts)).toBeNull();
    expect(validateShifts([])).toBe('shifts_required');
    expect(validateShifts([shifts[0]!, { ...shifts[1]!, key: 'A' }])).toBe('shift_key_duplicate');
    expect(validateShifts([{ ...shifts[0]!, key: 'a-1' }])).toBe('shift_key_invalid');
    expect(validateShifts([{ ...shifts[0]!, start: '6:00' }])).toBe('shift_time_invalid');
    expect(validateShifts([shifts[0]!, { ...shifts[1]!, start: '13:00' }])).toBe('shift_overlap');
    expect(validateShifts([{ key: 'A', names: { en: 'Day' }, start: '00:00', end: '00:00' }])).toBeNull();
  });
});

describe('custom fields', () => {
  const defs = [
    { key: 'mill', type: 'text' as const, names: { en: 'Mill' }, required: true },
    { key: 'temp', type: 'number' as const, names: { en: 'Temperature' }, required: false },
    { key: 'rolled_on', type: 'date' as const, names: { en: 'Rolled on' }, required: false },
  ];
  it('accepts and normalises valid values', () => {
    expect(validateCustomValues(defs, { mill: ' M1 ', temp: 1150.5, rolled_on: '2026-03-15' })).toEqual({ ok: true, values: { mill: 'M1', temp: '1150.5', rolled_on: '2026-03-15' } });
    expect(validateCustomValues(defs, { mill: 'M1', temp: '' })).toEqual({ ok: true, values: { mill: 'M1' } });
  });
  it('reports every problem', () => {
    const result = validateCustomValues(defs, { temp: 'hot', rolled_on: '2026-02-30', extra: 1 });
    expect(result).toEqual({ ok: false, issues: [{ key: 'extra', code: 'unknown_field' }, { key: 'mill', code: 'required' }, { key: 'temp', code: 'invalid_number' }, { key: 'rolled_on', code: 'invalid_date' }] });
  });
  it('validates definitions', () => {
    expect(validateFieldDefs(defs)).toBeNull();
    expect(validateFieldDefs([{ ...defs[0]!, key: 'Mill' }])).toBe('field_key_invalid');
    expect(validateFieldDefs([defs[0]!, defs[0]!])).toBe('field_key_duplicate');
    expect(validateFieldDefs([{ ...defs[0]!, names: { en: ' ' } }])).toBe('field_name_required');
  });
});

describe('batch number tokens', () => {
  const template = '{PREFIX}{YY}{MM}{DD}-{PRODUCT}-{SHIFT}-{SEQ:3}';
  const at = new Date('2026-03-15T10:00:00Z');
  it('accepts the context tokens and still rejects unknown ones', () => {
    expect(isValidContextTemplate(template, 'daily')).toBe(true);
    expect(isValidContextTemplate('{YYYY}{YY}{MM}{DD}{PRODUCT}{SHIFT}{SEQ:4}', 'daily')).toBe(true);
    expect(isValidContextTemplate('{PREFIX}-{PRODUCT}-{SEQ:3}', 'daily')).toBe(false); // daily reset needs a date in the number
    expect(isValidContextTemplate('{PREFIX}-{WHAT}-{YYYY}-{SEQ:3}', 'yearly')).toBe(false);
  });
  it('renders product, shift, date and sequence', () => {
    expect(renderContextNumber(template, { seq: 7, prefix: 'B', at, timeZone: 'Africa/Addis_Ababa' }, { product: 'R12', shift: 'a' })).toBe('B260315-R12-A-007');
  });
  it('cleans context values so they cannot break the format', () => {
    expect(sanitizeContextValue('r-12 {SEQ:3}', 10)).toBe('R12SEQ3');
    expect(renderContextNumber(template, { seq: 1, prefix: 'B', at, timeZone: 'UTC' }, { product: 'b500/d', shift: 'N' })).toBe('B260315-B500D-N-001');
  });
  it('refuses to render without the values it needs', () => {
    expect(() => renderContextNumber(template, { seq: 1, prefix: 'B', at, timeZone: 'UTC' }, { product: 'R12' })).toThrow('number_context_missing');
  });
});

describe('labels and ZPL', () => {
  const input: ZplLabelInput = {
    company: 'Vijay Steel', product: 'TMT bar ^Fe500~', size: '12 mm', grade: 'Fe500D', batchNo: 'B260315-R12-A-001', heatNo: 'H-2291', bundleNo: 'BD-2026-000042',
    weight: '2,450 kg', pieces: '200', date: '15 Mar 2026', qrPayload: bundleQrPayload('BD-2026-000042'), humanCode: 'BD-2026-000042',
    captions: { batch: 'BATCH', heat: 'HEAT', bundle: 'BUNDLE', weight: 'WEIGHT', pieces: 'PIECES', date: 'DATE' },
  };
  it('turns anything a printer cannot draw into plain ASCII', () => {
    expect(toAscii('Café ማሽን')).toBe('Cafe ?');
    expect(toAscii('a\u0000b\nc')).toBe('a b c');
  });
  it('escapes the characters that would break a ZPL field', () => {
    expect(escapeZplField('a^b~c\\d')).toBe('a\\5Eb\\7Ec\\5Cd');
  });
  it('builds a complete label', () => {
    const zpl = buildZpl(input, { widthMm: 100, heightMm: 150 });
    expect(zpl.startsWith('^XA\n')).toBe(true);
    expect(zpl.endsWith('^XZ\n')).toBe(true);
    expect(zpl).toContain(`^PW${mmToDots(100, 203)}`);
    expect(zpl).toContain('^PW799');
    expect(zpl).toContain('^LL1199');
    expect(zpl).toContain('TMT bar \\5EFe500\\7E');
    expect(zpl).toContain('BUNDLE: BD-2026-000042');
    expect(zpl).toContain('^FDQA,RBR:D:BD-2026-000042^FS');
    expect(zpl.match(/\^FD/g)!.length).toBe(zpl.match(/\^FS/g)!.length);
    expect(/[^\x20-\x7e\n]/.test(zpl)).toBe(false);
    // a caret or tilde in the data never appears raw inside a field
    expect(zpl.split('\n').filter((l) => l.includes('^FD')).every((l) => !/\^FD[^^]*[~]/.test(l))).toBe(true);
  });
  it('leaves out the bundle line on a batch label', () => {
    expect(buildZpl({ ...input, bundleNo: null }, { widthMm: 100, heightMm: 150 })).not.toContain('BUNDLE:');
  });
  it('reads scanned codes', () => {
    expect(parseLabelCode(batchQrPayload('B260315-R12-A-001'))).toEqual({ kind: 'batch', no: 'B260315-R12-A-001' });
    expect(parseLabelCode(' RBR:D:BD-2026-000042 ')).toEqual({ kind: 'bundle', no: 'BD-2026-000042' });
    expect(parseLabelCode('B260315-R12-A-001')).toEqual({ kind: 'any', no: 'B260315-R12-A-001' });
    expect(parseLabelCode('   ')).toBeNull();
    expect(parseLabelCode('a\nb')).toBeNull();
  });
  it('checks label sizes', () => {
    expect(validateLabelSize({ widthMm: 100, heightMm: 150 })).toBe(true);
    expect(validateLabelSize({ widthMm: 30, heightMm: 150 })).toBe(false);
    expect(validateLabelSize({ widthMm: 100, heightMm: 300 })).toBe(false);
    expect(validateLabelSize({ widthMm: Number.NaN, heightMm: 100 })).toBe(false);
  });
});

describe('source links', () => {
  it('returns the page of known source types', () => {
    expect(resolveSourceLink('weighbridge_transaction', 'abc-1')).toBe('/weighbridge/transactions/abc-1');
    expect(resolveSourceLink('production_batch', 'x y')).toBe('/batches/x%20y');
    expect(KNOWN_SOURCE_TYPES).toContain('stock_count');
  });
  it('gives nothing for unknown types, missing ids or pages that do not exist yet', () => {
    expect(resolveSourceLink('mystery', '1')).toBeNull();
    expect(resolveSourceLink('constructor', '1')).toBeNull();
    expect(resolveSourceLink('weighbridge_transaction', null)).toBeNull();
    expect(resolveSourceLink('weighbridge_transaction', '1', ['/batches/[id]'])).toBeNull();
    expect(resolveSourceLink('weighbridge_transaction', '1', ['/weighbridge/transactions/[id]'])).toBe('/weighbridge/transactions/1');
  });
});

describe('trace graph', () => {
  const lot = (id: string, supplierId: string | null, withSource = true): TraceLot => ({
    id, lotNo: `LOT-${id}`, itemId: 'i1', itemCode: 'SCRAP', itemNames: { en: 'Steel scrap' }, baseUnit: 'kg', supplierLotNo: null, receivedAt: new Date('2026-03-01T08:00:00Z'), qtyReceived: '10000.000',
    receiptNumber: `GR-${id}`, supplier: supplierId ? { id: supplierId, code: 'S1', names: { en: 'Metro Scrap' } } : null, source: withSource ? { type: 'weighbridge_transaction', id: `wb-${id}` } : null,
  });
  const trace: BatchTrace = {
    batch: { id: 'b1', batchNo: 'B260315-R12-A-001', status: 'released', productCode: 'TMT12', productNames: { en: 'TMT 12 mm' }, heatNumber: 'H1' }, baseUnit: 'kg',
    backward: [
      { consumptionId: 'c1', qtyBase: '4000.000', qtyKg: '4000.000', reversed: false, lot: lot('1', 's1') },
      { consumptionId: 'c2', qtyBase: '1000.000', qtyKg: '1000.000', reversed: false, lot: lot('1', 's1') },
      { consumptionId: 'c3', qtyBase: '500.000', qtyKg: '500.000', reversed: true, lot: lot('2', 's2') },
    ],
    forward: [
      { movementId: 'd1', number: 'LED-1', occurredAt: new Date(), qtyBase: '800.000', reversed: false, lotNo: 'LOT-F', party: { id: 'p1', code: 'C1', names: { en: 'BuildCo' } }, source: { type: 'weighbridge_transaction', id: 'wb-out' } },
      { movementId: 'd2', number: 'LED-2', occurredAt: new Date(), qtyBase: '100.000', reversed: true, lotNo: 'LOT-F', party: null, source: null },
    ],
  };
  const options = { locale: 'en' };
  it('builds the batch tree with both directions', () => {
    const tree = buildBatchTree(trace, options);
    expect(tree.title).toBe('B260315-R12-A-001');
    const [backward, forward] = tree.children;
    expect(backward!.children).toHaveLength(3);
    expect(backward!.children[2]!.reversed).toBe(true);
    const lotNode = backward!.children[0]!.children[0]!;
    expect(lotNode.children.map((c) => c.kind)).toEqual(['receipt', 'supplier', 'source']);
    expect(lotNode.children[2]!.href).toBe('/weighbridge/transactions/wb-1');
    expect(forward!.children.map((d) => d.title)).toEqual(['LED-1', 'LED-2']);
    expect(forward!.children[0]!.children.map((c) => c.title)).toEqual(['BuildCo', 'wb-out']);
  });
  it('draws each shared node once and leaves reversed entries out of the flow', () => {
    const flow = buildBatchFlow(trace, options);
    const ids = flow.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('lot:1');
    expect(ids).not.toContain('lot:2');
    expect(ids).not.toContain('dispatch:d2');
    const lotToBatch = flow.edges.find((e) => e.from === 'lot:1' && e.to === 'batch:b1');
    expect(lotToBatch?.qty).toBe('5000.000');
    expect(flow.nodes.find((n) => n.id === 'batch:b1')!.column).toBe(2);
    expect(flow.columns).toBe(5);
  });
  it('builds the forward tree of a raw lot', () => {
    const lotTrace: LotTrace = {
      lots: [{
        lot: lot('1', 's1'),
        usedBy: [{ consumptionId: 'c1', qtyBase: '4000.000', reversed: false, batch: trace.batch, dispatches: [trace.forward[0]!] }],
        directDispatches: [],
      }],
    };
    const [node] = buildLotTree(lotTrace, options);
    expect(node!.kind).toBe('lot');
    const batchNode = node!.children.find((c) => c.kind === 'batch')!;
    expect(batchNode.title).toBe('B260315-R12-A-001');
    expect(batchNode.children[0]!.kind).toBe('dispatch');
  });
});

describe('messages', () => {
  const root = join(process.cwd(), 'messages');
  const locales = ['en', 'hi', 'am', 'om'];
  const flatten = (value: unknown, prefix = ''): Record<string, string> =>
    typeof value === 'string' ? { [prefix]: value } : Object.fromEntries(Object.entries(value as object).flatMap(([k, v]) => Object.entries(flatten(v, prefix ? `${prefix}.${k}` : k))));
  const load = (locale: string, ns: string) => flatten(JSON.parse(readFileSync(join(root, locale, `${ns}.json`), 'utf8')));
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

  for (const ns of ['batches', 'labels', 'trace']) {
    it(`${ns}: same keys, no empty values, same placeholders in all four languages`, () => {
      const en = load('en', ns);
      for (const locale of locales) {
        const messages = load(locale, ns);
        expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
        for (const [key, text] of Object.entries(messages)) {
          expect(text.trim(), `${locale}.${ns}.${key}`).not.toBe('');
          expect(placeholders(text), `${locale}.${ns}.${key}`).toBe(placeholders(en[key]!));
        }
      }
    });
    it(`${ns}: Hindi and Amharic are written in their own scripts`, () => {
      for (const [locale, script] of [['hi', /[\u0900-\u097f]/], ['am', /[\u1200-\u137f]/]] as const) {
        for (const [key, text] of Object.entries(load(locale, ns))) expect(script.test(text), `${locale}.${ns}.${key}`).toBe(true);
      }
    });
  }
  it('has a message for every error code the module can raise', () => {
    const source = [...readdirSync(join(process.cwd(), 'src/modules/batches/server')), ...readdirSync(join(process.cwd(), 'src/modules/batches/lib'))];
    expect(source.length).toBeGreaterThan(0);
    const errors = load('en', 'batches');
    const codes = new Set<string>();
    for (const dir of ['server', 'lib']) {
      for (const file of readdirSync(join(process.cwd(), 'src/modules/batches', dir)).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))) {
        const text = readFileSync(join(process.cwd(), 'src/modules/batches', dir, file), 'utf8');
        for (const m of text.matchAll(/new BatchError\('(\w+)'/g)) codes.add(m[1]!);
        for (const m of text.matchAll(/code: '(batch_\w+|shift_\w+)'/g)) codes.add(m[1]!);
      }
    }
    for (const code of ['illegal_transition', 'system_only', 'override_required', 'reason_required', 'shifts_required', 'shift_key_invalid', 'shift_key_duplicate', 'shift_time_invalid', 'shift_name_required', 'shift_overlap', 'field_key_invalid', 'field_key_duplicate', 'field_name_required', 'too_many_fields']) codes.add(code);
    for (const code of codes) expect(errors[`errors.${code}`], code).toBeTruthy();
  });
});
