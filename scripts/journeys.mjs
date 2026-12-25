// Runtime journeys against a RUNNING server with demo data: `JOURNEY_ALLOW_WRITES=1 node scripts/journeys.mjs`.
// It creates a user and a stock receipt, so use it only on a throw-away database (after `npm run db:demo`).
// Covers: (a) create user + first login, (c/h) receipt delivered exactly once, (e) unknown certificate,
// (j) anonymous and auditor probes of every API route, (k) audit chain. Exit code 1 on any failure.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { anonymousOk, fillPath, isPublic, isSelfService, readOnlyWriteOk, routeMethods, routeUrl, thousandths } from './lib/journey-rules.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const password = process.env.DEV_USERS_PASSWORD ?? 'Rebar-Demo-2026-ok';
if (process.env.JOURNEY_ALLOW_WRITES !== '1') {
  console.error('This writes test data. Run it on a throw-away database only, with JOURNEY_ALLOW_WRITES=1.');
  process.exit(1);
}

let failures = 0;
const check = (ok, label, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || !detail ? '' : ` -> ${detail}`}`);
};

async function call(session, method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: { origin: base, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(session ? { cookie: session.cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (session && set) session.cookie = set;
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a file or an empty answer */ }
  return { status: res.status, data: json?.data, code: json?.error?.code, headers: res.headers, cookie: set, text: text.slice(0, 200) };
}
const why = (r) => `${r.status} ${r.code ?? r.text}`;

async function signIn(username, pass) {
  const r = await call(null, 'POST', '/api/auth/login', { username, password: pass });
  if (r.status !== 200) throw new Error(`sign-in ${username}: ${why(r)}`);
  return { cookie: r.cookie };
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/^route\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
const routes = walk('src/app/api').map((f) => ({ url: routeUrl(f), methods: routeMethods(readFileSync(f, 'utf8')) }));

async function probe(label, session, pick, good) {
  let count = 0;
  const bad = [];
  for (const { url, methods } of routes) {
    for (const method of methods) {
      if (!pick(url, method)) continue;
      count++;
      const r = await call(session ? { ...session } : null, method, fillPath(url), method === 'GET' || method === 'DELETE' ? undefined : {});
      if (!good(r.status)) bad.push(`${method} ${url} ${why(r)}`);
    }
  }
  check(count > 0 && bad.length === 0, `(j) ${label}: ${count} requests`, `\n     ${bad.join('\n     ')}`);
}

async function newUser(admin) {
  const username = `journey.${Date.now().toString(36)}`;
  const made = await call(admin, 'POST', '/api/users', { username, fullName: 'Journey Check', roles: ['hr'] });
  check(made.status === 201 && !!made.data?.temporaryPassword, '(a) administrator creates a user', why(made));
  if (!made.data?.temporaryPassword) return;
  const user = await signIn(username, made.data.temporaryPassword);
  const early = await call(user, 'GET', '/api/employees');
  check(early.code === 'password_change_required', '(a) temporary password must be changed first', why(early));
  const next = `Jn-${randomUUID()}`;
  const changed = await call(user, 'POST', '/api/auth/change-password', { current: made.data.temporaryPassword, next });
  check(changed.status === 200, '(a) password change', why(changed));
  const fresh = await signIn(username, next);
  const mine = await call(fresh, 'GET', '/api/employees');
  check(mine.status === 200, '(a) HR role reads employees', why(mine));
  const denied = await call(fresh, 'POST', '/api/inventory/movements/receive', {});
  check(denied.status === 403, '(j) HR role cannot receive stock', why(denied));
}

async function receiveOnce(admin) {
  const onHand = async () => {
    const r = await call(admin, 'GET', '/api/inventory/stock?q=RM-BIL');
    const row = r.data?.rows?.find((x) => x.code === 'RM-BIL');
    if (!row) throw new Error(`RM-BIL not found (run npm run db:demo): ${why(r)}`);
    return row;
  };
  const before = await onHand();
  const body = { kind: 'receipt', itemId: before.itemId, quantity: '1.000', unit: before.unit };
  const headers = { 'x-client-mutation-id': randomUUID() };
  const first = await call(admin, 'POST', '/api/inventory/movements/receive', body, headers);
  check(first.status === 201, '(c) receive goods', why(first));
  const again = await call(admin, 'POST', '/api/inventory/movements/receive', body, headers);
  check(again.status === 201 && again.headers.get('x-idempotent-replay') === 'true', '(h) resent request is replayed', why(again));
  const after = await onHand();
  check(thousandths(after.onHand) - thousandths(before.onHand) === 1000n, '(h) stock moved exactly once', `${before.onHand} -> ${after.onHand}`);
}

try {
  await probe('no session is refused', null, (url) => !isPublic(url), anonymousOk);
  const auditor = await signIn('dev.auditor', password);
  await probe('auditor cannot write', auditor, (url, method) => method !== 'GET' && !isPublic(url) && !isSelfService(url), readOnlyWriteOk);
  const admin = await signIn('dev.admin', password);
  await newUser(admin);
  await receiveOnce(admin);
  const cert = await call(null, 'GET', `/api/verify/${'0'.repeat(43)}`);
  check(cert.status === 404 || cert.status === 400, '(e) unknown certificate token is rejected', why(cert));
  const chain = await call(admin, 'POST', '/api/audit/verify', {});
  check(chain.data?.ok === true && chain.data.checked > 0, '(k) audit chain verifies', why(chain));
} catch (error) {
  check(false, 'journey stopped', error.message);
}
console.log(failures ? `${failures} failure(s)` : 'all journeys passed');
process.exit(failures ? 1 : 0);
