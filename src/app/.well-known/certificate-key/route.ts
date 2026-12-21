import { db } from '@/db/client';
import { keyFingerprint } from '@/modules/quality/lib/fingerprint';
import { listPublicKeys } from '@/modules/quality/server/keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public keys only, including retired ones so older certificates stay checkable. */
export async function GET() {
  const keys = await listPublicKeys(db);
  return Response.json(
    { algorithm: 'Ed25519', keys: keys.map((k) => ({ publicKey: k.publicKey, fingerprint: keyFingerprint(k.publicKey), active: k.active })) },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
