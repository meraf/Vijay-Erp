// Creates (or resets) one demo user per system role in a DEVELOPMENT database: `npm run dev:users`.
// Usernames dev.<role>, one shared password printed at the end. Refuses to run in production.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { newId } from '../src/lib/ids.ts';
import { permissionsEntries, roleGrantEntries } from '../src/generated/permissions.gen.ts';
import { SYSTEM_ROLES } from '../src/modules/auth/lib/roles.ts';
import { hashPassword } from '../src/modules/auth/server/password-hash.ts';
import { syncRolesAndPermissions } from '../src/modules/auth/server/seed.ts';
import { rows, sql } from '../src/modules/inventory/server/sql.ts';

try {
  process.loadEnvFile('.env');
} catch {
  /* no .env file: the variables come from the environment */
}

const production = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production' || process.env.APP_ENV === 'production';
if (production) {
  console.error('dev:users refused: this is a production environment. Demo users are for development databases only.');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('dev:users: DATABASE_URL is not set.');
  process.exit(1);
}
if (!/@(localhost|127\.0\.0\.1|\[::1\]|db|postgres)[:/]/.test(url) && process.env.DEV_USERS_ALLOW_REMOTE !== '1') {
  console.error('dev:users refused: DATABASE_URL is not a local database. Set DEV_USERS_ALLOW_REMOTE=1 only for a throw-away development database.');
  process.exit(1);
}

const PASSWORD = process.env.DEV_USERS_PASSWORD || 'Rebar-Demo-2026-ok';
const LOCALES = ['en', 'hi', 'am', 'om'];
const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  const orm = drizzle(client);
  const hash = await hashPassword(PASSWORD);
  await orm.transaction(async (tx) => {
    await syncRolesAndPermissions(tx, { permissions: permissionsEntries, grants: roleGrantEntries });
    for (const [index, role] of SYSTEM_ROLES.entries()) {
      const username = `dev.${role.key.replace(/_/g, '-')}`;
      const [found] = await rows(tx, sql`SELECT id FROM users WHERE username = ${username}`);
      const existing = found?.id;
      const id = existing ?? newId();
      if (existing) {
        await tx.execute(sql`UPDATE users SET password_hash = ${hash}, is_active = true, must_change_password = false, full_name = ${`Demo ${role.names.en}`} WHERE id = ${id}::uuid`);
      } else {
        await tx.execute(sql`
          INSERT INTO users (id, username, full_name, password_hash, locale, is_active, must_change_password)
          VALUES (${id}::uuid, ${username}, ${`Demo ${role.names.en}`}, ${hash}, ${LOCALES[index % LOCALES.length]}, true, false)`);
      }
      await tx.execute(sql`DELETE FROM user_roles WHERE user_id = ${id}::uuid`);
      await tx.execute(sql`INSERT INTO user_roles (user_id, role_key) VALUES (${id}::uuid, ${role.key})`);
      console.log(`  ${username.padEnd(28)} ${role.key.padEnd(22)} lands on ${role.landing}`);
    }
  });
  console.log(`dev:users: ${SYSTEM_ROLES.length} demo users ready. Password for all: ${PASSWORD}`);
} catch (error) {
  const message = error instanceof Error ? error.message.split(/\bparams?:/i)[0] : String(error);
  console.error(`dev:users failed: ${message}`);
  if (/relation .* does not exist/i.test(message)) console.error('Run `npm run db:migrate` first.');
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
