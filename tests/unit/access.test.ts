// Who may call what: every API route and every signed-in page, checked against the permission registry.
// A new route or page changes `route-access.txt`; review the line, then run `npx vitest run tests/unit/access -u`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { navEntries } from '@/generated/nav.gen';
import { permissionsEntries, roleGrantEntries } from '@/generated/permissions.gen';
import { ROLE_KEYS } from '@/modules/auth/lib/roles';
import { routeMethods, routeUrl } from '../../scripts/lib/journey-rules.mjs';

interface Access { auth?: string; permission?: string; anyOf?: readonly string[] }
vi.mock('@/lib/api/route', async (original) => ({
  ...(await original<object>()),
  apiRoute: (access: Access) => Object.assign(async () => new Response(), { access }),
}));

const known = new Set(permissionsEntries.map((p) => p.key));
const can = (role: string, need: readonly string[]) => role === 'admin' || need.length === 0 || need.some((p) => roleGrantEntries[role]?.includes(p));
const walk = (dir: string, file: RegExp): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path, file) : file.test(name) ? [path.replaceAll('\\', '/')] : [];
});

/** Writes without a route-level permission: own data, public by design, or checked inside the handler. */
const OPEN_WRITES = [
  /^\/api\/auth\//, /^\/api\/me(\/|$)/, /^\/api\/notifications\//, /^\/api\/help\/tour$/,
  /^\/api\/files(\/|$)/, // the file's purpose names the permission
  /^\/api\/reports\/\[reportId\]\/presets$/, // the report names the permission
  /^\/api\/attendance\/ingest$/, /^\/api\/sync\/(push|blob)$/, // signed by a device or site token
];
/** Writes a read-only role may make: they export, and leave an audit entry. */
const AUDITOR_WRITES = ['audit.view', 'audit.verify', 'weighbridge.reports', 'weighbridge.integrity', 'reports.view', 'reports.export'];

interface Row { method: string; url: string; custom: boolean; public: boolean; need: string[] }
const rows: Row[] = [];
beforeAll(async () => {
  for (const file of walk('src/app/api', /^route\.tsx?$/)) {
    const mod = (await import(/* @vite-ignore */ `../../${file}`)) as Record<string, { access?: Access }>;
    for (const method of routeMethods(readFileSync(file, 'utf8'))) {
      const access = mod[method]?.access;
      rows.push({ method, url: routeUrl(file), custom: !access, public: access?.auth === 'public', need: access?.permission ? [access.permission] : [...(access?.anyOf ?? [])] });
    }
  }
}, 60_000);

describe('API route access', () => {
  it('names only permissions that exist', () => {
    expect(rows.flatMap((r) => r.need.filter((p) => !known.has(p)).map((p) => `${r.url}: ${p}`))).toEqual([]);
  });
  it('has no unexplained write without a permission', () => {
    const open = rows.filter((r) => r.method !== 'GET' && r.need.length === 0 && !OPEN_WRITES.some((re) => re.test(r.url)));
    expect(open.map((r) => `${r.method} ${r.url}`)).toEqual([]);
  });
  it('lets the auditor make no write other than an export', () => {
    const writes = rows.filter((r) => r.method !== 'GET' && r.url !== '/api/dashboard/layout' /* own layout */ && r.need.some((p) => can('auditor', [p]) && !AUDITOR_WRITES.includes(p)));
    expect(writes.map((r) => `${r.method} ${r.url}`)).toEqual([]);
  });
  it('matches the reviewed list', async () => {
    const lines = rows.map((r) => `${r.method} ${r.url} ${r.custom ? 'own-check' : r.public ? 'public' : r.need.join('|') || 'signed-in'}`).sort();
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./route-access.txt');
  });
});

describe('shared lookups', () => {
  // Product and party pickers read the master data snapshot; without it these screens show blanks.
  it('lets every role on a stock, production, quality or gate screen read master data', () => {
    const uses = ['inventory.view', 'batches.view', 'quality.view', 'weighbridge.view'];
    expect(ROLE_KEYS.filter((role) => can(role, uses) && !can(role, ['masterdata.view']))).toEqual([]);
  });
});

describe('page access', () => {
  const root = 'src/app/[locale]/(app)';
  const pages = walk(root, /^page\.tsx$/).map((file) => {
    const source = readFileSync(file, 'utf8');
    const rule = source.match(/guardedPage\('[^']*', ('[^']+')/) ?? source.match(/pageAccess\(\{[^}]*?(?:permission|anyOf): ([^}]*)\}/s);
    return {
      url: file.slice(root.length, -'/page.tsx'.length),
      guarded: /guardedPage|pageAccess|requireReport|getCurrentUser/.test(source),
      redirectOnly: /redirect\(\{ href:/.test(source) && !/return </.test(source),
      need: [...(rule?.[1] ?? '').matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)].map((m) => m[1]!),
    };
  });
  it('checks every page on the server, unless it only redirects', () => {
    expect(pages.filter((p) => !p.guarded && !p.redirectOnly).map((p) => p.url)).toEqual([]);
  });
  it('names only permissions that exist', () => {
    expect(pages.flatMap((p) => p.need.filter((k) => !known.has(k)).map((k) => `${p.url}: ${k}`))).toEqual([]);
  });
  it('never shows a role a menu entry whose page refuses it', () => {
    const refused = navEntries.flatMap((entry) => {
      const page = pages.find((p) => p.url === entry.href);
      return ROLE_KEYS.filter((role) => page && can(role, entry.permission ? [entry.permission] : []) && !can(role, page.need)).map((role) => `${role}: ${entry.href}`);
    });
    expect(refused).toEqual([]);
  });
});
