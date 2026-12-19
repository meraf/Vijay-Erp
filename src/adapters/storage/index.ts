import { serverEnv } from '@/config/env';
import { createLocalStorage } from './local';
import { createS3Storage } from './s3';
import type { Storage } from './types';
import { createBlobStorage } from './vercel-blob';

export type { Storage } from './types';
export { assertSafeKey, storageKey } from './key';

type Env = ReturnType<typeof serverEnv>;

/** Chooses the driver exactly as `parseEnv` resolved `STORAGE_DRIVER` (explicit value, else Blob when its token exists, else local). */
export function createStorage(env: Env): Storage {
  switch (env.STORAGE_DRIVER) {
    case 's3': {
      const missing = (['S3_BUCKET'] as const).filter((name) => !env[name]);
      if (missing.length > 0) throw new Error(`storage_not_configured:${missing.join(',')}`);
      return createS3Storage({
        bucket: env.S3_BUCKET!, region: env.S3_REGION ?? 'us-east-1', endpoint: env.S3_ENDPOINT,
        accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, forcePathStyle: env.S3_FORCE_PATH_STYLE,
      });
    }
    case 'vercel-blob':
      return createBlobStorage(env.BLOB_READ_WRITE_TOKEN);
    default:
      return createLocalStorage(env.STORAGE_LOCAL_DIR);
  }
}

let shared: Storage | undefined;
/** The process-wide storage. Nothing correctness-relevant is cached in it, so it is safe on stateless functions. */
export function getStorage(): Storage {
  return (shared ??= createStorage(serverEnv()));
}
