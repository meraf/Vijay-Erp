// Wipes EVERY table and starts clean: `CONFIRM_RESET=yes npm run db:reset`, then `npm run db:migrate && npm run db:seed` (and `npm run db:demo`).
// Only for a throw-away or demo database. It refuses without CONFIRM_RESET=yes.
import postgres from 'postgres';

try { process.loadEnvFile(); } catch { /* no .env file */ }
const url = process.env.DATABASE_URL;
if (!url) { console.error('db:reset: DATABASE_URL is not set.'); process.exit(1); }
if (process.env.CONFIRM_RESET !== 'yes') {
  console.error('db:reset refused: this deletes ALL data in the database. Run it again with CONFIRM_RESET=yes if that is what you want.');
  process.exit(1);
}
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await sql.unsafe('CREATE SCHEMA public');
  console.log('db:reset: schema "public" recreated, the database is empty. Now run: npm run db:migrate && npm run db:seed');
} finally {
  await sql.end();
}
