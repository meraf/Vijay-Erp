// Pure rules used by scripts/journeys.mjs (unit tested in tests/unit/journey-rules.test.ts).

const DUMMY_ID = '00000000-0000-7000-8000-000000000000';

/** `src/app/api/users/[id]/route.ts` -> `/api/users/[id]`. */
export const routeUrl = (file) => file.replaceAll('\\', '/').replace(/^.*src\/app/, '').replace(/\/route\.tsx?$/, '');

/** The HTTP methods a route file exports, including `export { X as GET }` and re-exports. */
export const routeMethods = (source) => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => new RegExp(`export[^;\\n]*\\b${m}\\b`).test(source));

/** Replaces dynamic segments with values that match no record, so a probe cannot change data. */
export const fillPath = (url) => url.replace(/\[([^\]]+)\]/g, (_, name) => (/^(id|passId)$/.test(name) ? DUMMY_ID : name === 'slot' ? '1' : 'none'));

/** Routes that answer without a session by design (public, or protected by their own token). */
const PUBLIC = [/^\/api\/health$/, /^\/api\/auth\/(login|logout|setup|cleanup)$/, /^\/api\/verify\//, /^\/api\/sync\/(blob|pull|push|status)$/, /^\/api\/attendance\/ingest$/];
export const isPublic = (url) => PUBLIC.some((re) => re.test(url));

/** Writes on the user's own data or print log, or routes that look the record up before checking the permission. */
const SELF_SERVICE = [/^\/api\/auth\//, /^\/api\/me(\/|$)/, /^\/api\/notifications\//, /^\/api\/reports\/[^/]+\/presets$/, /^\/api\/files(\/|$)/, /^\/api\/audit\/verify$/, /^\/api\/(reports\/hub|dashboard\/layout|print\/audit|help\/tour)$/,
  // A POST that only exports: it needs weighbridge.reports, which the auditor holds, and writes the print log.
  /^\/api\/weighbridge\/history\/bulk$/];
export const isSelfService = (url) => SELF_SERVICE.some((re) => re.test(url));

/** A request without a session must be refused. */
export const anonymousOk = (status) => status === 401;
/** A write by a read-only role must be refused by the permission check, which runs before body validation. */
export const readOnlyWriteOk = (status) => status === 403;

/** Decimal(18,3) string to integer thousandths, without floating point. */
export function thousandths(value) {
  const m = /^(-?)(\d+)(?:\.(\d{0,3})0*)?$/.exec(String(value));
  if (!m) throw new Error(`not a quantity: ${value}`);
  const n = BigInt(m[2]) * 1000n + BigInt((m[3] ?? '').padEnd(3, '0'));
  return m[1] ? -n : n;
}
