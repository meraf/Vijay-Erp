import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { openStore } from '../camera/store.ts';
import { frame } from './frame.ts';

export async function register(app: FastifyInstance) {
  const count = Math.min(4, Math.max(0, Number(process.env.GATEWAY_SIMULATE_CAMERAS) || 0));
  app.get('/sim/:n', (req, reply) => {
    const n = Number((req.params as { n: string }).n);
    if (!(n >= 1 && n <= count)) return void reply.code(404).send();
    reply.hijack();
    reply.raw.writeHead(200, { 'content-type': 'application/octet-stream' });
    let tick = 0;
    const timer = setInterval(() => { if (!reply.raw.writableNeedDrain) reply.raw.write(frame(n, tick++)); }, 200);
    req.raw.socket.once('close', () => clearInterval(timer));
  });
  // Registers (or removes) the simulated cameras through the normal camera API.
  const sync = async () => {
    const { port } = app.server.address() as AddressInfo;
    const scheme = process.env.GATEWAY_TLS_CERT ? 'https' : 'http';
    const host = process.env.GATEWAY_HOST ?? '127.0.0.1';
    const base = `${scheme}://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/sim/`;
    const headers = { 'x-gateway-token': openStore(app.dataDir).token };
    for (let n = 1; n <= 4; n++) {
      const url = new URL(base + n).href;
      if (n <= count) await app.inject({ method: 'POST', url: '/api/cameras/probe', headers, payload: { url, name: `Simulator ${n}` } });
      else await app.inject({ method: 'DELETE', url: `/api/cameras/${createHash('sha256').update(url).digest('hex').slice(0, 16)}`, headers });
    }
  };
  app.addHook('onListen', (done) => { void sync(); done(); });
}
