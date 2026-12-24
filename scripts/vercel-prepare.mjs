// Runs before `next build` on Vercel (see vercel.json) and works anywhere DATABASE_URL is set:
//   1. applies pending database migrations   (RUN_MIGRATIONS_ON_BUILD; unset = yes, except preview deployments)
//   2. upserts roles and permissions         (with 1, idempotent)
//   3. loads demo users and demo data        (only when SEED_DEMO=1)
// With RUN_MIGRATIONS_ON_BUILD=true a failure stops the build; with it unset the failure is printed and the build goes on.
import { spawnSync } from 'node:child_process';
import { deploymentWarnings, migrationPlan } from './lib/vercel-build-core.mjs';

if (process.env.VERCEL) for (const w of deploymentWarnings(process.env)) console.warn(`vercel-prepare: WARNING ${w}`);
const plan = migrationPlan(process.env);
if (!plan.run) { console.log(`vercel-prepare: database steps skipped: ${plan.reason}.`); process.exit(0); }
if (!process.env.DATABASE_URL) {
  console.log('vercel-prepare: DATABASE_URL is not set, skipping the database steps.');
  process.exit(plan.strict ? 1 : 0);
}

const run = (label, args) => {
  console.log(`vercel-prepare: ${label}`);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (r.status !== 0) {
    console.error(`vercel-prepare: "${label}" failed (exit ${r.status}). ${plan.strict ? 'Stopping the build.' : 'Continuing the build; run it by hand and read the message above.'}`);
    if (plan.strict) process.exit(1);
  }
  return r.status === 0;
};
const tsx = ['node_modules/tsx/dist/cli.mjs', '--tsconfig', 'tsconfig.scripts.json'];
const registries = run('registries', ['scripts/build-registries.mjs']);
if (run('migrate', ['scripts/migrate.mjs']) && registries) {
  run('seed roles and permissions', [...tsx, 'scripts/seed.mjs']);
  if (/^(1|true|yes)$/i.test(process.env.SEED_DEMO ?? '')) run('demo data', [...tsx, 'scripts/demo.mjs']);
}
