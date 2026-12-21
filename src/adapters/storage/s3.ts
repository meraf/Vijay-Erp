import type { Storage } from './types';
import { createObjectStorage, type ObjectTransport } from './object';

export interface S3Config {
  bucket: string;
  region: string;
  /** Set for MinIO and other S3-compatible servers. */
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  /** MinIO needs path-style addressing (`http://host:9000/bucket/key`). */
  forcePathStyle?: boolean;
}

const notFound = (error: unknown) => {
  const e = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === 'NoSuchKey' || e.name === 'NotFound' || e.Code === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404;
};

/** AWS SDK v3 transport. The SDK is imported on first use so tests and other drivers never load it. */
export function createS3Transport(config: S3Config): ObjectTransport {
  const load = async () => {
    const sdk = await import('@aws-sdk/client-s3');
    const client = new sdk.S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle ?? false,
      // Newer SDKs add checksums by default, which some S3-compatible servers reject. Send them only when S3 requires it.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: config.accessKeyId && config.secretAccessKey ? { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } : undefined,
    });
    return { sdk, client };
  };
  let cached: ReturnType<typeof load> | undefined;
  const get = () => (cached ??= load());
  const Bucket = config.bucket;

  return {
    async put({ key, body, contentType }) {
      const { sdk, client } = await get();
      await client.send(new sdk.PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.byteLength }));
    },
    async head(key) {
      const { sdk, client } = await get();
      try {
        const out = await client.send(new sdk.HeadObjectCommand({ Bucket, Key: key }));
        return { size: Number(out.ContentLength ?? 0) };
      } catch (error) {
        if (notFound(error)) return null;
        throw error;
      }
    },
    async read(key, range) {
      const { sdk, client } = await get();
      try {
        const out = await client.send(new sdk.GetObjectCommand({ Bucket, Key: key, Range: range ? `bytes=${range.start}-${range.end}` : undefined }));
        return (out.Body as NodeJS.ReadableStream | undefined) ?? null;
      } catch (error) {
        if (notFound(error)) return null;
        throw error;
      }
    },
    async remove(key) {
      const { sdk, client } = await get();
      await client.send(new sdk.DeleteObjectCommand({ Bucket, Key: key }));
    },
    async list(prefix) {
      const { sdk, client } = await get();
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const out = await client.send(new sdk.ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        for (const item of out.Contents ?? []) if (item.Key) keys.push(item.Key);
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
  };
}

export const createS3Storage = (config: S3Config, transport: ObjectTransport = createS3Transport(config)): Storage => createObjectStorage(transport);
