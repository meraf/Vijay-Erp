// Pure rules of scripts/migrate-from-vercel.mjs (tested without a database).

export const MAINTENANCE_KEY = 'system.maintenance';
/** Columns that point at stored objects; every referenced object must exist on the plant disk with this hash. */
export const FILE_REFERENCES = [
  { table: 'files', key: 'key' },
  { table: 'generated_documents', key: 'storage_key' },
  { table: 'evidence_images', key: 'storage_key' },
];

export class MigrateError extends Error {}

/** postgres.js sends unknown URL parameters to the server, which rejects libpq-only ones such as Neon's. */
export function cleanUrl(url) {
  const u = new URL(url);
  u.searchParams.delete('channel_binding');
  return u.toString();
}

const sameDatabase = (a, b) => {
  const [x, y] = [new URL(a), new URL(b)];
  return x.hostname === y.hostname && (x.port || '5432') === (y.port || '5432') && x.pathname === y.pathname;
};

export function parseOptions(argv, env) {
  const options = { check: false, maintenance: null, fromStorage: null, drainSeconds: 65, reportDir: '.data/migration' };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = () => {
      const next = argv[(i += 1)];
      if (next === undefined || next.startsWith('--')) throw new MigrateError(`${flag} needs a value`);
      return next;
    };
    if (flag === '--check') options.check = true;
    else if (flag === '--maintenance') options.maintenance = value();
    else if (flag === '--from-storage') options.fromStorage = value();
    else if (flag === '--drain-seconds') options.drainSeconds = Number(value());
    else if (flag === '--report-dir') options.reportDir = value();
    else throw new MigrateError(`Unknown option: ${flag}`);
  }
  if (options.maintenance !== null && !['on', 'off'].includes(options.maintenance)) throw new MigrateError('--maintenance takes on or off');
  if (!Number.isInteger(options.drainSeconds) || options.drainSeconds < 0) throw new MigrateError('--drain-seconds must be 0 or more');
  if (!env.SOURCE_DATABASE_URL) throw new MigrateError('SOURCE_DATABASE_URL is required (the hosted database, direct connection)');
  if (options.maintenance) return options;
  if (!env.TARGET_DATABASE_URL) throw new MigrateError('TARGET_DATABASE_URL is required (a new, empty plant database)');
  if (sameDatabase(env.SOURCE_DATABASE_URL, env.TARGET_DATABASE_URL)) throw new MigrateError('Source and target are the same database');
  if (!['vercel-blob', 's3'].includes(options.fromStorage)) throw new MigrateError('--from-storage must be vercel-blob or s3');
  if (!env.TO_STORAGE_LOCAL_DIR) throw new MigrateError('TO_STORAGE_LOCAL_DIR is required (the plant storage folder)');
  return options;
}

/** `repo`, `source`, `target` are lists of { name, checksum }. Pass target only after the restore. */
export function migrationProblems(repo, source, target) {
  const problems = [];
  const index = (list) => new Map(list.map((m) => [m.name, m.checksum]));
  const compare = (label, expected, actual) => {
    const [e, a] = [index(expected), index(actual)];
    for (const [name, checksum] of e) {
      if (!a.has(name)) problems.push(`${label}: ${name} is missing`);
      else if (a.get(name) !== checksum) problems.push(`${label}: ${name} has a different checksum`);
    }
    for (const name of a.keys()) if (!e.has(name)) problems.push(`${label}: ${name} is unexpected`);
  };
  compare('hosted database against this code', repo, source);
  if (target) compare('plant database against hosted database', source, target);
  return problems;
}

/** Both arguments map a name to a value (row count, sequence position). */
export function compareMaps(source, target) {
  return [...new Set([...Object.keys(source), ...Object.keys(target)])].sort().map((name) => ({
    name, source: source[name] ?? null, target: target[name] ?? null, ok: source[name] === target[name],
  }));
}

export const SWITCH_OVER = [
  'Copy APP_SECRET and CERT_SIGNING_PRIVATE_KEY (if set) from Vercel to the plant server. With another APP_SECRET, certificate signing, bank details and terminal tokens cannot be read.',
  'Give the storage folder to the service user, for example: chown -R rebar:rebar /var/lib/rebar-erp/storage',
  'Start the plant app, then check https://<server>/api/health?deep=1',
  'Sign in, open a recent weighbridge PDF and a photo, and open the verify page of an existing certificate.',
  'Printed certificates carry the old web address in their QR code: move that domain to the plant server, or keep the Vercel deployment redirecting to it.',
  'Point the fingerprint gateway, the workstations and installed PWAs at the new address. Send queued offline entries from each device before removing the old app.',
  'Run a first backup and a restore dry run (docs/BACKUPS.md).',
  'Keep the hosted database and blob store unchanged, in maintenance mode, for at least two weeks.',
];
export const ROLLBACK = [
  'Stop the plant app.',
  'Run: node scripts/migrate-from-vercel.mjs --maintenance off   (the Vercel app accepts changes again)',
  'Point the domain, gateway and workstations back to Vercel.',
  'Anything entered on the plant server after switch-over is not on Vercel: export it with a backup and re-enter it.',
];

export function reportMarkdown(report) {
  const table = (rows) => ['| Name | Hosted | Plant | Result |', '|---|---|---|---|',
    ...rows.map((r) => `| ${r.name} | ${r.source ?? '-'} | ${r.target ?? '-'} | ${r.ok ? 'ok' : 'DIFFERENT'} |`)].join('\n');
  const list = (items) => items.map((x, i) => `${i + 1}. ${x}`).join('\n');
  return [
    `# Migration report ${report.startedAt}`,
    `Result: ${report.ok ? 'PASSED' : 'FAILED'}`,
    ...(report.problems.length ? ['## Problems', list(report.problems)] : []),
    '## Row counts', table(report.counts),
    '## Sequences', report.sequences.length ? table(report.sequences) : 'None.',
    `## Stored files\n${report.files.checked} database references checked, ${report.files.bad} missing or different.`,
    ...(report.ok ? ['## Switch-over checklist', list(SWITCH_OVER), '## Rollback', list(ROLLBACK)] : []),
    '',
  ].join('\n\n');
}
