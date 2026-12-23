// Optional fingerprint plug-in. Does nothing unless ADMS_PORT is set; attendance never depends on it.
import { join } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { same } from '../../security.ts';
import { openStore } from '../camera/store.ts';
import { openDevices } from './devices.ts';
import { createForwarder } from './forwarder.ts';
import { isSerial } from './parser.ts';
import { Queue } from './queue.ts';
import { createAdmsServer } from './server.ts';

const FLUSH_EVERY_MS = 5_000;

export async function register(app: FastifyInstance) {
  // A busy port or a damaged data file must not stop the cameras and the rest of the gateway.
  await start(app).catch((error: unknown) => console.error(`ADMS listener not started: ${error instanceof Error ? error.message : String(error)}`));
}

async function start(app: FastifyInstance) {
  const env = process.env;
  const port = env.ADMS_PORT;
  if (!port) return;
  const dir = join(app.dataDir, 'adms');
  const queue = new Queue(dir);
  const devices = openDevices(dir);
  const erpUrl = env.ADMS_ERP_URL || null;
  if (!erpUrl) console.warn('ADMS_ERP_URL is not set: punches are queued but not forwarded.');
  const forwarder = createForwarder({ queue, devices, erpUrl });
  const flush = () => void forwarder.flush().catch((e: unknown) => console.error(`ADMS forward failed: ${e instanceof Error ? e.message : e}`));
  const zone = env.ADMS_TIMEZONE_MINUTES?.trim();
  const server = createAdmsServer({ queue, devices, dir, timeZoneMinutes: zone && Number.isInteger(Number(zone)) ? Number(zone) : null, onQueued: flush });

  const host = env.ADMS_HOST ?? '0.0.0.0';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(port), host, resolve);
  });
  const timer = setInterval(flush, FLUSH_EVERY_MS);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  console.log(`ADMS listener on http://${host}:${port} (${queue.size} batch(es) waiting)`);

  // Management API for the ERP screens, paired with the same token as the cameras. It is read on each
  // request: opening the store here would stop the camera module from printing a new pairing token.
  const guard = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!same(String(req.headers['x-gateway-token'] ?? ''), openStore(app.dataDir).token)) {
      return reply.code(401).send({ ok: false, error: { code: 'not_paired' } });
    }
  };

  app.get('/api/adms', { preHandler: guard }, async () => ({
    ok: true,
    data: {
      devices: devices.list().map(({ serial, lastSeenAt }) => ({ serial, lastSeenAt })), // tokens are write-only
      unknown: devices.unknown(),
      ...forwarder.status(),
    },
  }));

  app.post('/api/adms/devices', { preHandler: guard }, async (req, reply) => {
    const { serial, token } = (req.body ?? {}) as { serial?: unknown; token?: unknown };
    if (typeof serial !== 'string' || !isSerial(serial) || typeof token !== 'string' || !/^[\x21-\x7e]{16,200}$/.test(token)) {
      return reply.code(400).send({ ok: false, error: { code: 'invalid_device' } });
    }
    devices.register(serial, token);
    forwarder.retryNow();
    flush();
    return { ok: true, data: null };
  });

  app.delete('/api/adms/devices/:serial', { preHandler: guard }, async (req, reply) => {
    const { serial } = req.params as { serial: string };
    return devices.remove(serial) ? { ok: true, data: null } : reply.code(404).send({ ok: false, error: { code: 'device_not_found' } });
  });
}
