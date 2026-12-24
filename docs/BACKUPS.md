# Backups (plant server)

On Vercel the database provider owns backups. This page applies to the plant server with `STORAGE_DRIVER=local`.

## What a backup holds
One encrypted file `rebar-<UTC time>.rbk` (AES-256-GCM) with a `pg_dump` of the database, every stored file and a SHA-256 manifest. After writing, the file is decrypted, unpacked, compared with the manifest and its dump catalogue read; only then does it get its final name. Keep `BACKUP_PASSPHRASE` away from the server: without it no backup can be restored. `APP_SECRET` is **not** in the backup; store it with the passphrase.

## Schedule
- Docker: the `backup` service runs once a day.
- systemd: `rebar-backup.timer` (02:00). Check with `systemctl list-timers rebar-backup.timer` and `journalctl -u rebar-backup`.
- Cron instead of systemd: `0 2 * * * cd /opt/rebar-erp && set -a && . /etc/rebar-erp/erp.env && node scripts/backup.mjs`
- Windows: `deploy\windows\schedule-backup.ps1`.

The Backups page (**Administration > Backups**, permission `system.backup`) lists backups, starts one, checks one again and downloads it. It warns when no good backup is newer than 36 hours.

## Retention
The newest backup of each of the last N days, weeks and months is kept (**Settings > Backups**, or `BACKUP_KEEP_*` until saved there). A second backup on the same day replaces the earlier one. A file that fails a check is marked damaged, never counts towards retention and is never deleted automatically.

## Off-site copy
Set `BACKUP_S3_BUCKET` and the related `BACKUP_S3_*` variables. Each run uploads every good backup not yet copied, so missed nights are caught up once the internet returns. Uploads carry a checksum and the size is compared afterwards. The same retention applies to the bucket.

## Restore drill (do it monthly)
1. `npm run restore -- <file.rbk> --dry-run` checks passphrase, hashes and dump.
2. Full drill: create an empty database and folder, then
   `RESTORE_DATABASE_URL=postgres://.../drill RESTORE_STORAGE_DIR=/tmp/drill npm run restore -- <file.rbk>`
3. Point a test instance at them, sign in, open a PDF and a photo, then delete both.

Docker: see `DEPLOY_SERVER_LINUX.md`.
