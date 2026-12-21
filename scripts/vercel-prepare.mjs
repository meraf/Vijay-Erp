// Runs before `next build` on Vercel (see vercel.json) and works anywhere DATABASE_URL is set:
//   1. applies pending database migrations        (always)
//   2. upserts roles and permissions              (always, idempotent)
//   3. loads demo users and demo data             (only when SEED_DEMO=1; does nothing when demo items already exist)
// A failure here is printed loudly but never stops the build: the site still deploys and the log tells you what to run by hand.
import { spawnSync } from 'node:child_process';

if (process.env.SKIP_DB_PREPARE === '1') { console.log('vercel-prepare: SKIP_DB_PREPARE=1, nothing to do.'); process.exit(0); }
if (!process.env.DATABASE_URL) { console.log('vercel-prepare: DATABASE_URL is not set, skipping the database steps.'); process.exit(0); }

const run = (label, args) => {
  console.log(`vercel-prepare: ${label}`);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (r.status !== 0) console.error(`vercel-prepare: "${label}" failed (exit ${r.status}). Continuing the build; run it by hand and read the message above.`);
  return r.status === 0;
};
const tsx = ['node_modules/tsx/dist/cli.mjs', '--tsconfig', 'tsconfig.scripts.json'];
const registries = run('registries', ['scripts/build-registries.mjs']);
if (run('migrate', ['scripts/migrate.mjs']) && registries) {
  run('seed roles and permissions', [...tsx, 'scripts/seed.mjs']);
  if (/^(1|true|yes)$/i.test(process.env.SEED_DEMO ?? '')) run('demo data', [...tsx, 'scripts/demo.mjs']);
}
