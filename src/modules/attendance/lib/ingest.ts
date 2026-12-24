// Server side of the gateway ingest contract (services/device-gateway/README.md): body shape and request signature.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const MAX_SKEW_SECONDS = 300;

const code = z.number().int().min(0).max(1_000).nullable().optional();
export const ingestBody = z.object({
  serial: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  batchId: z.string().min(1).max(80),
  punches: z.array(z.object({
    pin: z.string().min(1).max(32),
    /** Terminal wall-clock time, in the plant time zone. */
    at: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/),
    status: code,
    verify: code,
    workCode: z.union([z.string().max(32), z.number()]).nullable().optional(),
  })).min(1).max(200),
});
export type IngestBody = z.output<typeof ingestBody>;

export const newDeviceToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

const equal = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export interface SignedRequest { serial: string; token: string; timestamp: string; signature: string; rawBody: string }

/** Both comparisons always run, so timing does not say which one failed or whether the serial exists. */
export function verifySignature(req: SignedRequest, storedHash: string | null): boolean {
  const tokenOk = equal(tokenHash(req.token), storedHash ?? '0'.repeat(64));
  const expected = createHmac('sha256', req.token).update(`${req.timestamp}\n${req.serial}\n${req.rawBody}`).digest('hex');
  const signatureOk = equal(expected, req.signature.toLowerCase());
  return storedHash !== null && tokenOk && signatureOk;
}

export const timestampFresh = (timestamp: string, now: Date) =>
  /^\d{1,12}$/.test(timestamp) && Math.abs(now.getTime() / 1000 - Number(timestamp)) <= MAX_SKEW_SECONDS;

/** Status keys: 0 check-in, 1 check-out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out. */
export function punchDirection(status: number | null | undefined, useStatusKeys: boolean): 'in' | 'out' | 'auto' {
  if (!useStatusKeys) return 'auto';
  if (status === 0 || status === 3 || status === 4) return 'in';
  if (status === 1 || status === 2 || status === 5) return 'out';
  return 'auto';
}
