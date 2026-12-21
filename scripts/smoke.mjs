// Smoke test against a running server: `npm run smoke` (BASE_URL, SMOKE_USER, SMOKE_PASSWORD optional).
// Signs in, opens every page that needs no record id and every list API, and reports status and time.
// Exit code 1 when anything answers 5xx or an unexpected 4xx.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const user = process.env.SMOKE_USER ?? 'dev.admin';
const password = process.env.SMOKE_PASSWORD ?? 'Rebar-Demo-2026-ok';
const locale = process.env.SMOKE_LOCALE ?? 'en';

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name === 'page.tsx' || name === 'route.ts') out.push(p);
  }
  return out;
}
const pages = walk('src/app/[locale]/(app)')
  .filter((p) => p.endsWith('page.tsx'))
  .map((p) => '/' + p.replace(/^src\/app\/\[locale\]\/\(app\)\//, '').replace(/\/?page\.tsx$/, ''))
  .filter((p) => !p.includes('['));
const apis = [
  '/api/auth/session', '/api/me', '/api/notifications/unread-count', '/api/sync/status', '/api/inventory/stock', '/api/inventory/movements', '/api/inventory/lots',
  '/api/inventory/counts', '/api/inventory/reasons', '/api/inventory/alert-rules', '/api/batches', '/api/batches/settings', '/api/quality/inspections', '/api/quality/templates',
  '/api/quality/held', '/api/quality/certificates', '/api/quality/parameters', '/api/quality/settings', '/api/masterdata/items', '/api/masterdata/parties', '/api/masterdata/units',
  '/api/masterdata/categories', '/api/masterdata/snapshot', '/api/users', '/api/roles', '/api/permissions', '/api/settings', '/api/numbering', '/api/audit', '/api/reports',
  '/api/company', '/api/notifications', '/api/print/defaults', '/api/health',
];

let cookie = '';
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ username: user, password }) });
if (!login.ok) { console.error('login failed', login.status, await login.text()); process.exit(1); }
cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');

let bad = 0;
const row = (kind, path, status, ms, note = '') => {
  const ok = status < 400 || status === 307;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${kind} ${String(status).padEnd(3)} ${String(ms).padStart(5)} ms  ${path} ${note}`);
};
for (const path of pages) {
  const t = performance.now();
  const res = await fetch(`${base}/${locale}${path === '/' ? '' : path}`, { headers: { cookie }, redirect: 'manual' });
  const text = await res.text();
  const broken = /Application error|Internal Server Error|digest=/.test(text) && res.status < 400;
  row('page', path, broken ? 500 : res.status, Math.round(performance.now() - t), `${Math.round(text.length / 1024)} KB`);
}
for (const path of apis) {
  const t = performance.now();
  const res = await fetch(`${base}${path}`, { headers: { cookie } });
  await res.arrayBuffer();
  row('api ', path, res.status, Math.round(performance.now() - t));
}
console.log(bad ? `\n${bad} problem(s)` : '\nall good');
process.exit(bad ? 1 : 0);
