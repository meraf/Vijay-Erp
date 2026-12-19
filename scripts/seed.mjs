// Idempotent role and permission seed: `npm run db:seed` (run after `npm run db:migrate`, safe on every deploy).
// Upserts the registered permissions and the ten system roles, and gives each role its default grants ONLY for
// permissions that are new, so changes an administrator made in the UI survive. Never touches users.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { permissionsEntries, roleGrantEntries } from '../src/generated/permissions.gen.ts';
import { writeAudit } from '../src/modules/audit/server/index.ts';
import { syncRolesAndPermissions } from '../src/modules/auth/server/seed.ts';

try {
  process.loadEnvFile('.env');
} catch {
  /* no .env file: the variables come from the environment */
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('db:seed: DATABASE_URL is not set.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  const orm = drizzle(sql);
  const result = await orm.transaction(async (tx) => {
    const done = await syncRolesAndPermissions(tx, { permissions: permissionsEntries, grants: roleGrantEntries });
    if (done.grantsAdded > 0) {
      await writeAudit(tx, { action: 'auth.seed', entityType: 'role', entityId: 'system', at: new Date(), actor: { userId: null, label: 'seed' }, summary: done });
    }
    return done;
  });
  console.log(`db:seed: ${result.permissions} permissions, ${result.roles} roles, ${result.grantsAdded} grant(s) added.`);
} catch (error) {
  const message = error instanceof Error ? error.message.split(/\bparams?:/i)[0] : String(error);
  console.error(`db:seed failed: ${message}`);
  if (/relation .* does not exist/i.test(message)) console.error('Run `npm run db:migrate` first.');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
