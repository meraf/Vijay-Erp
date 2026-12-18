import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collect, findModules, writeAll } from './registries-core.mjs';

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'reg-'));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return root;
}

describe('registries collector', () => {
  it('writes empty arrays and the banner when nothing exists', () => {
    const root = tree({ 'a/readme.md': 'x' });
    const out = collect(root);
    expect(Object.keys(out).sort()).toEqual(
      ['dashboard', 'header', 'nav', 'permissions', 'reports', 'search', 'settings'].map((n) => `${n}.gen.ts`),
    );
    expect(out['nav.gen.ts']).toContain('AUTO-GENERATED');
    expect(out['nav.gen.ts']).toContain('const sources: Mod[] = [];');
    rmSync(root, { recursive: true });
  });

  it('picks a new module nav.ts up in sorted order, without other edits', () => {
    const root = tree({ 'zeta/nav.ts': 'export const nav = [];', 'x/nav.ts': 'export const nav = [];', 'alpha/search.ts': '' });
    expect(findModules(root, 'nav')).toEqual(['x', 'zeta']);
    const nav = collect(root)['nav.gen.ts'];
    expect(nav.indexOf("@/modules/x/nav")).toBeLessThan(nav.indexOf("@/modules/zeta/nav"));
    expect(collect(root)['nav.gen.ts']).toBe(nav); // deterministic
    rmSync(root, { recursive: true });
  });

  it('writeAll skips unchanged files', () => {
    const root = tree({ 'm/nav.ts': 'export const nav = [];' });
    const out = join(root, 'gen');
    expect(writeAll(root, out)).toHaveLength(7);
    expect(writeAll(root, out)).toHaveLength(0);
    rmSync(root, { recursive: true });
  });

  it('real tree: permissions and reports of the existing modules are collected', () => {
    const modules = fileURLToPath(new URL('../../src/modules/', import.meta.url));
    const out = collect(modules);
    for (const m of ['batches', 'inventory', 'weighbridge']) {
      expect(out['permissions.gen.ts']).toContain(`@/modules/${m}/permissions`);
    }
    expect(out['permissions.gen.ts']).toContain('roleGrantEntries');
    expect(out['reports.gen.ts']).toContain('@/modules/inventory/reports');
    expect(out['reports.gen.ts']).toContain('@/modules/batches/reports');
    expect(readFileSync(new URL('./registries-core.mjs', import.meta.url), 'utf8')).toContain('AUTO-GENERATED');
  });
});
