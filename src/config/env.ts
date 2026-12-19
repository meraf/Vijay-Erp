import { z } from 'zod';

const text = z.string().optional();
const url = z.string().url().optional();
const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  APP_ROLE: z.enum(['standalone', 'site', 'cloud']).default('standalone'),
  BUILD_TARGET: z.enum(['vercel', 'server']).default('vercel'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  APP_SECRET: z.string().min(32).optional(),
  /** When set, the first-run /setup page asks for it, so a fresh public deployment cannot be claimed by a stranger. */
  SETUP_TOKEN: text,
  /** Secret for scheduled maintenance calls such as /api/auth/cleanup (Vercel Cron sends it as a Bearer token). */
  CRON_SECRET: z.string().min(16).optional(),
  DATABASE_URL: text,
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(5),
  DATABASE_PREPARE: flag,
  AUTO_MIGRATE: flag,
  STORAGE_DRIVER: z.enum(['local', 's3', 'vercel-blob']).optional(),
  STORAGE_LOCAL_DIR: z.string().default('.data/storage'),
  S3_ENDPOINT: url,
  S3_REGION: text,
  S3_BUCKET: text,
  S3_ACCESS_KEY_ID: text,
  S3_SECRET_ACCESS_KEY: text,
  S3_FORCE_PATH_STYLE: flag,
  BLOB_READ_WRITE_TOKEN: text,
  OCR_DRIVER: z.enum(['browser', 'worker']).default('browser'),
  OCR_WORKER_URL: url,
  OCR_WORKER_TOKEN: text,
  OCR_WORKER_ACCESS: z.enum(['server', 'browser']).default('server'),
  NEXT_PUBLIC_DEVICE_GATEWAY_URL: z.string().url().default('http://localhost:4100'),
  SYNC_ENABLED: flag,
  SYNC_PEER_URL: url,
  SYNC_SITE_ID: text,
  SYNC_SITE_TOKEN: text,
  SYNC_ALLOW_PAYROLL: flag,
  CERT_SIGNING_PRIVATE_KEY: text,
  DEFAULT_LOCALE: z.enum(['en', 'hi', 'am', 'om']).default('en'),
  DEFAULT_TIMEZONE: z.string().default('Africa/Addis_Ababa'),
});

export function parseEnv(source: Record<string, string | undefined>) {
  const env = schema.parse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  return { ...env, STORAGE_DRIVER: env.STORAGE_DRIVER ?? (env.BLOB_READ_WRITE_TOKEN ? 'vercel-blob' : 'local') };
}

export function serverEnv() {
  if (typeof window !== 'undefined') throw new Error('server_env_in_browser');
  return parseEnv(process.env);
}

export const clientEnv = {
  deviceGatewayUrl: process.env.NEXT_PUBLIC_DEVICE_GATEWAY_URL || 'http://localhost:4100',
};
