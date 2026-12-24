// Encrypted backup of the plant database and stored files. See docs/BACKUPS.md.
//   npm run backup                          (reads .env)
//   node scripts/backup.mjs                 (systemd / Docker / cron: variables already set)
import { backupConfig, createBackup, readStoredSettings } from './lib/backup-ops.mjs';

const env = process.env;
let stored = {};
if (env.DATABASE_URL) {
  // If the settings cannot be read, the environment values apply; pg_dump reports a real database problem.
  stored = await readStoredSettings(env.DATABASE_URL).catch((error) => {
    console.warn(`Saved backup settings not read: ${error.message}`);
    return {};
  });
}
const config = backupConfig(env, stored);
try {
  const result = await createBackup(config);
  console.log(`Backup written and verified: ${result.path}`);
  if (result.offsite.failed > 0) console.warn('Off-site copy is pending; the next run tries again.');
  else if (config.offsiteEnabled) console.log(`Off-site copies uploaded: ${result.offsite.uploaded}`);
} catch (error) {
  console.error(`BACKUP FAILED: ${error.code ?? error.message}${error.params?.name ? ` (${error.params.name})` : ''}`);
  process.exitCode = 1;
}
