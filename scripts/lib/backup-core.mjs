import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, readdir, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';

const MAGIC = Buffer.from('RBKP0001');
const HEADER = MAGIC.length + 16 + 12;
const NAME = /^rebar-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.rbk$/;

const keyFor = (pass, salt) => {
  if (!pass || pass.length < 16) throw new Error('BACKUP_PASSPHRASE must be at least 16 characters');
  return scryptSync(pass, salt, 32);
};

export async function encryptFile(input, output, pass) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([MAGIC, salt, iv]);
  const cipher = createCipheriv('aes-256-gcm', keyFor(pass, salt), iv);
  cipher.setAAD(header);
  await pipeline(createReadStream(input), async function* (source) {
    yield header;
    for await (const chunk of source) yield cipher.update(chunk);
    yield cipher.final();
    yield cipher.getAuthTag();
  }, createWriteStream(output, { flags: 'wx', mode: 0o600 }));
}

export async function decryptFile(input, output, pass) {
  const { size } = await stat(input);
  if (size < HEADER + 16) throw new Error('Not a backup file (too short)');
  const header = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(16);
  const handle = await open(input, 'r');
  try {
    await handle.read(header, 0, HEADER, 0);
    await handle.read(tag, 0, 16, size - 16);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, 8).equals(MAGIC)) throw new Error('Not a backup file');
  const decipher = createDecipheriv('aes-256-gcm', keyFor(pass, header.subarray(8, 24)), header.subarray(24));
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  const body = size > HEADER + 16
    ? createReadStream(input, { start: HEADER, end: size - 17 })
    : [];
  try {
    await pipeline(body, decipher, createWriteStream(output, { flags: 'wx', mode: 0o600 }));
  } catch (error) {
    await rm(output, { force: true });
    throw new Error('Wrong passphrase, or the backup is damaged or altered', { cause: error });
  }
}

export async function manifest(dir) {
  const result = {};
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    result[relative(dir, path).replaceAll('\\', '/')] = hash.digest('hex');
  }
  return result;
}

/** Returns the backup file names that the retention policy no longer needs. */
export function selectExpired(names, { daily = 7, weekly = 4, monthly = 12 } = {}) {
  const backups = names.filter((name) => NAME.test(name)).sort().reverse();
  const keep = new Set(backups.slice(0, 1));
  const rules = [
    [daily, (m) => `${m[1]}${m[2]}${m[3]}`],
    [weekly, (m) => Math.floor((Date.UTC(+m[1], m[2] - 1, +m[3]) / 86400000 + 3) / 7)],
    [monthly, (m) => `${m[1]}${m[2]}`],
  ];
  for (const [limit, bucket] of rules) {
    const seen = new Set();
    for (const name of backups) {
      const key = bucket(NAME.exec(name));
      if (seen.size < limit && !seen.has(key)) {
        seen.add(key);
        keep.add(name);
      }
    }
  }
  return backups.filter((name) => !keep.has(name));
}

/** Connection settings go through the environment so the password never shows in the process list. */
export function pgEnv(url) {
  const u = new URL(url);
  const sslmode = u.searchParams.get('sslmode');
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(sslmode ? { PGSSLMODE: sslmode } : {}),
  };
}

export const run = (command, args, env = process.env) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`))));
  });
