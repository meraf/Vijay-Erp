import { describe, expect, it } from 'vitest';
import { permissions, roleGrants } from '../permissions';
import { createBody, issueBody, labelsQuery, listQuery, lotTraceQuery, outputBody, parseBundleSelection, printedBody, scanQuery } from './api-schemas';

const id = '0190a000-0000-7000-8000-000000000001';
const id2 = '0190a000-0000-7000-8000-000000000002';

describe('list query', () => {
  it('applies defaults', () => {
    const q = listQuery.parse({});
    expect(q).toMatchObject({ page: 1, pageSize: 25, sort: 'production_date', dir: 'desc' });
    expect(q.status).toBeUndefined();
  });
  it('accepts repeated and comma separated statuses', () => {
    expect(listQuery.parse({ status: ['draft', 'on_hold'] }).status).toEqual(['draft', 'on_hold']);
    expect(listQuery.parse({ status: 'draft,released' }).status).toEqual(['draft', 'released']);
    expect(listQuery.parse({ status: '' }).status).toBeUndefined();
  });
  it('rejects unknown statuses, bad dates and oversized pages', () => {
    expect(listQuery.safeParse({ status: 'nope' }).success).toBe(false);
    expect(listQuery.safeParse({ from: '20.12.2026' }).success).toBe(false);
    expect(listQuery.safeParse({ pageSize: '500' }).success).toBe(false);
  });
});

describe('write bodies', () => {
  it('create needs a product id', () => {
    expect(createBody.safeParse({}).success).toBe(false);
    expect(createBody.parse({ productItemId: id, heatNumber: ' H-7 ' }).heatNumber).toBe('H-7');
  });
  it('issue and output take the batch id from the URL', () => {
    expect(issueBody.safeParse({ lines: [{ itemId: id, quantity: '12.500' }] }).success).toBe(true);
    expect(issueBody.safeParse({ lines: [] }).success).toBe(false);
    expect(outputBody.safeParse({ quantity: '1000.000', pieces: 80 }).success).toBe(true);
    expect(outputBody.safeParse({ quantity: '1e3', pieces: 80 }).success).toBe(false);
    expect(outputBody.parse({ quantity: '5', pieces: 1 })).toMatchObject({ unit: 'kg', completeBatch: true });
  });
});

describe('labels query and selection', () => {
  it('defaults to a PDF and reads flags', () => {
    expect(labelsQuery.parse({})).toMatchObject({ format: 'pdf', batch: false });
    expect(labelsQuery.parse({ format: 'zpl', batch: '1' })).toMatchObject({ format: 'zpl', batch: true });
    expect(labelsQuery.safeParse({ format: 'exe' }).success).toBe(false);
    expect(labelsQuery.safeParse({ locale: 'fr' }).success).toBe(false);
  });
  it('parses bundle selections', () => {
    expect(parseBundleSelection(undefined)).toBeUndefined();
    expect(parseBundleSelection('all')).toBe('all');
    expect(parseBundleSelection(`${id},${id2},${id}`)).toEqual([id, id2]);
    expect(() => parseBundleSelection('abc')).toThrow();
    expect(() => parseBundleSelection(Array.from({ length: 201 }, (_, i) => `0190a000-0000-7000-8000-${String(i).padStart(12, '0')}`).join(','))).toThrow();
  });
  it('marking printed needs something to mark', () => {
    expect(printedBody.safeParse({}).success).toBe(false);
    expect(printedBody.safeParse({ batch: true }).success).toBe(true);
    expect(printedBody.safeParse({ bundleIds: [id] }).success).toBe(true);
    expect(printedBody.safeParse({ bundleIds: ['x'] }).success).toBe(false);
  });
});

describe('scan and lot trace queries', () => {
  it('needs a code', () => {
    expect(scanQuery.safeParse({ code: '  ' }).success).toBe(false);
    expect(scanQuery.parse({ code: ' RBR:B:X ' }).code).toBe('RBR:B:X');
  });
  it('lot trace needs exactly one reference', () => {
    expect(lotTraceQuery.safeParse({}).success).toBe(false);
    expect(lotTraceQuery.safeParse({ lotId: id, lotNo: 'L1' }).success).toBe(false);
    expect(lotTraceQuery.safeParse({ lotNo: 'L1' }).success).toBe(true);
    expect(lotTraceQuery.safeParse({ lotId: id }).success).toBe(true);
  });
});

describe('role grants', () => {
  const keys = new Set(permissions.map((p) => p.key));
  it('cover the nine non-admin roles with known keys', () => {
    expect(Object.keys(roleGrants).sort()).toEqual(['auditor', 'hr', 'manager', 'production', 'qc_manager', 'quality_technician', 'store_keeper', 'supervisor', 'weighbridge_operator']);
    for (const list of Object.values(roleGrants)) for (const k of list) expect(keys.has(k)).toBe(true);
  });
  it('follow the role table', () => {
    expect(roleGrants.production).toEqual(['batches.view', 'batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace']);
    expect(roleGrants.supervisor).toEqual(roleGrants.production);
    expect(roleGrants.weighbridge_operator).toEqual([]);
    expect(roleGrants.hr).toEqual([]);
    expect(roleGrants.qc_manager).toContain('batches.status_override');
    expect(roleGrants.auditor!.every((k) => /\.(view|trace)$/.test(k))).toBe(true);
    expect(new Set(roleGrants.manager)).toEqual(keys);
  });
});
