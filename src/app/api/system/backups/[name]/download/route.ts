import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { downloadPath } from '@/modules/backup/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The file stays encrypted: restoring it needs BACKUP_PASSPHRASE. */
export const GET = apiRoute({ permission: 'system.backup', params: z.object({ name: z.string().max(80) }) }, async (c) => {
  const file = await downloadPath(c.tx, c.params.name, { actor: c.actor, now: c.now, ip: c.ip });
  return new Response(Readable.toWeb(createReadStream(file.path)) as ReadableStream, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="${c.params.name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
