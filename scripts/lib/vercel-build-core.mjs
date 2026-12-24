// Pure decisions for the Vercel build step (scripts/vercel-prepare.mjs).
const yes = (v) => /^(1|true|yes|on)$/i.test((v ?? '').trim());
const no = (v) => /^(0|false|no|off)$/i.test((v ?? '').trim());

/** `strict` means a failed database step must fail the build. */
export function migrationPlan(env) {
  const flag = (env.RUN_MIGRATIONS_ON_BUILD ?? '').trim();
  if (flag && !yes(flag) && !no(flag)) throw new Error(`RUN_MIGRATIONS_ON_BUILD must be true or false, not "${flag}"`);
  if (yes(env.SKIP_DB_PREPARE)) return { run: false, strict: false, reason: 'SKIP_DB_PREPARE is set' };
  if (no(flag)) return { run: false, strict: false, reason: 'RUN_MIGRATIONS_ON_BUILD is false' };
  if (yes(flag)) return { run: true, strict: true, reason: 'RUN_MIGRATIONS_ON_BUILD is true' };
  if (env.VERCEL_ENV === 'preview') return { run: false, strict: false, reason: 'preview deployment (set RUN_MIGRATIONS_ON_BUILD=true to migrate its database)' };
  return { run: true, strict: false, reason: 'default' };
}

/** Settings that build fine but break at run time on Vercel. Never includes secret values. */
export function deploymentWarnings(env) {
  const out = [];
  const driver = env.STORAGE_DRIVER || (env.BLOB_READ_WRITE_TOKEN ? 'vercel-blob' : 'local');
  if (!env.DATABASE_URL) out.push('DATABASE_URL is not set.');
  if ((env.APP_SECRET ?? '').length < 32) out.push('APP_SECRET must have at least 32 characters.');
  if (driver === 'local') out.push('Storage is "local" but the disk is read-only: connect Vercel Blob or set STORAGE_DRIVER=s3.');
  if (yes(env.DATABASE_PREPARE) && /-pooler\.|:6543\b/.test(env.DATABASE_URL ?? '')) out.push('Set DATABASE_PREPARE=false for a transaction pooler.');
  if (!env.PUBLIC_BASE_URL || /localhost|127\.0\.0\.1/.test(env.PUBLIC_BASE_URL)) out.push('PUBLIC_BASE_URL must be the public address, or QR codes will not open.');
  if (env.BUILD_TARGET === 'server') out.push('BUILD_TARGET must be "vercel" here.');
  if (yes(env.AUTO_MIGRATE)) out.push('AUTO_MIGRATE does nothing; use RUN_MIGRATIONS_ON_BUILD.');
  if (env.OCR_DRIVER === 'worker' && env.OCR_WORKER_ACCESS !== 'browser') out.push('Vercel cannot reach a LAN OCR worker: use OCR_DRIVER=browser or OCR_WORKER_ACCESS=browser.');
  if (env.VERCEL_ENV === 'production' && yes(env.SEED_DEMO)) out.push('SEED_DEMO loads demo users into production.');
  return out;
}
