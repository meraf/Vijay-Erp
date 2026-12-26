import { serverEnv } from '@/config/env';
import { newId } from '@/lib/ids';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { createPrivateKey, type KeyObject } from 'node:crypto';
import { decryptPrivateKey, encryptPrivateKey, generateKeyPair, parsePrivateKeyEnv } from '../lib/signing';
import { QualityError } from '../lib/types';

const KEY_LOCK = 727277;
const ENV_MARK = 'env';

export interface Signer { keyId: string; privateKey: KeyObject; publicPem: string }

async function activeRow(tx: Executor) {
  return one<{ id: string; publicKey: string; encrypted: string }>(tx, sql`SELECT id, public_key AS "publicKey", encrypted_private_key AS encrypted FROM signing_keys WHERE active`);
}

/**
 * The active signing key. Generated on first use and stored encrypted with `APP_SECRET` (AES-256-GCM). When `CERT_SIGNING_PRIVATE_KEY`
 * is set it wins: its public key becomes the active row (an earlier key is kept inactive so old certificates still verify).
 */
export async function loadSigner(tx: Executor, env: { APP_SECRET?: string; CERT_SIGNING_PRIVATE_KEY?: string } = serverEnv()): Promise<Signer> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${KEY_LOCK})`);
  let row = await activeRow(tx);
  if (env.CERT_SIGNING_PRIVATE_KEY) {
    let parsed: ReturnType<typeof parsePrivateKeyEnv>;
    try { parsed = parsePrivateKeyEnv(env.CERT_SIGNING_PRIVATE_KEY); } catch { throw new QualityError('signing_key_invalid', {}, 500); }
    if (!row || row.publicKey.trim() !== parsed.publicPem.trim()) {
      const known = await one<{ id: string }>(tx, sql`SELECT id FROM signing_keys WHERE public_key = ${parsed.publicPem}`);
      await tx.execute(sql`UPDATE signing_keys SET active = false WHERE active`);
      if (known) await tx.execute(sql`UPDATE signing_keys SET active = true WHERE id = ${known.id}::uuid`);
      else await tx.execute(sql`INSERT INTO signing_keys (id, public_key, encrypted_private_key, active) VALUES (${newId()}::uuid, ${parsed.publicPem}, ${ENV_MARK}, true)`);
      row = await activeRow(tx);
    }
    return { keyId: row!.id, privateKey: createPrivateKey(parsed.privatePem), publicPem: row!.publicKey };
  }
  if (!env.APP_SECRET) throw new QualityError('signing_not_configured', {}, 500);
  if (!row) {
    const pair = generateKeyPair();
    await tx.execute(sql`INSERT INTO signing_keys (id, public_key, encrypted_private_key, active) VALUES (${newId()}::uuid, ${pair.publicKey}, ${encryptPrivateKey(pair.privateKey, env.APP_SECRET)}, true)`);
    row = await activeRow(tx);
  }
  if (row!.encrypted === ENV_MARK) throw new QualityError('signing_key_env_missing', {}, 500); // key lives in the environment only
  try {
    return { keyId: row!.id, privateKey: createPrivateKey(decryptPrivateKey(row!.encrypted, env.APP_SECRET)), publicPem: row!.publicKey };
  } catch {
    throw new QualityError('signing_key_unreadable', {}, 500); // APP_SECRET changed since the key was created
  }
}

export type SignerState = 'present' | 'stored' | 'onFirstUse' | 'missing' | 'invalid' | 'envMissing' | 'unreadable';

/** Read-only twin of `loadSigner` for the health page: says whether signing would work, without creating or switching a key. */
export async function signerState(tx: Executor, env: { APP_SECRET?: string; CERT_SIGNING_PRIVATE_KEY?: string } = serverEnv()): Promise<SignerState> {
  if (env.CERT_SIGNING_PRIVATE_KEY) {
    try { parsePrivateKeyEnv(env.CERT_SIGNING_PRIVATE_KEY); return 'present'; } catch { return 'invalid'; }
  }
  if (!env.APP_SECRET) return 'missing';
  const row = await activeRow(tx);
  if (!row) return 'onFirstUse';
  if (row.encrypted === ENV_MARK) return 'envMissing';
  try { createPrivateKey(decryptPrivateKey(row.encrypted, env.APP_SECRET)); return 'stored'; } catch { return 'unreadable'; }
}

export async function listPublicKeys(tx: Executor) {
  return rows<{ id: string; publicKey: string; active: boolean; createdAt: string }>(tx, sql`SELECT id, public_key AS "publicKey", active, created_at::text AS "createdAt" FROM signing_keys ORDER BY created_at`);
}
