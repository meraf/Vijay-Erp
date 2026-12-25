import { describe, expect, it } from 'vitest';
import * as batches from '@/modules/batches/permissions';
import * as inventory from '@/modules/inventory/permissions';
import * as weighbridge from '@/modules/weighbridge/permissions';
import { ROLE_KEYS } from './lib/roles';

const modules = { inventory, batches, weighbridge };
const READ_ONLY = /\.(view|trace|integrity|verify|reports)$/;

describe.each(Object.entries(modules))('%s roleGrants', (_name, mod) => {
  const keys = new Set(mod.permissions.map((p) => p.key));
  it('covers all roles except the implicit admin, and nothing else', () => {
    expect(Object.keys(mod.roleGrants).sort()).toEqual(ROLE_KEYS.filter((r) => r !== 'admin').sort());
  });
  it('only grants permissions the module declares', () => {
    for (const list of Object.values(mod.roleGrants)) for (const key of list) expect(keys.has(key)).toBe(true);
  });
  it('gives the auditor read-only permissions and the manager everything', () => {
    expect(mod.roleGrants.auditor!.every((k) => READ_ONLY.test(k))).toBe(true);
    expect(new Set(mod.roleGrants.manager)).toEqual(keys);
  });
});

describe('role defaults from the product table', () => {
  it('gives each floor role what it needs', () => {
    expect(weighbridge.roleGrants.weighbridge_operator).toEqual(['weighbridge.view', 'weighbridge.operate', 'weighbridge.close', 'weighbridge.manual_weight']);
    expect(inventory.roleGrants.weighbridge_operator).toEqual(['inventory.view']);
    expect(batches.roleGrants.production).toEqual(expect.arrayContaining(['batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace']));
    expect(batches.roleGrants.qc_manager).toContain('batches.status_override');
    expect(batches.roleGrants.quality_technician).toEqual(['batches.view', 'batches.trace']);
    expect(inventory.roleGrants.hr).toEqual([]);
    expect(weighbridge.roleGrants.store_keeper).toEqual([]);
  });
});
