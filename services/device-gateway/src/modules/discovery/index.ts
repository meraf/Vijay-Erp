import { randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { Bonjour } from 'bonjour-service';
import type { FastifyInstance } from 'fastify';
import { same } from '../../security.ts';
import { openStore } from '../camera/store.ts';
import { parseHosts, probeXml, rtspCandidates } from './onvif.ts';

function scan(ms = 3000): Promise<string[]> {
  return new Promise((resolve) => {
    const hosts = new Set<string>();
    const socket = createSocket('udp4');
    const bonjour = new Bonjour(undefined, () => undefined);
    bonjour.find({ type: 'rtsp' }, (s) => hosts.add(s.referer?.address ?? s.host));
    socket.on('message', (m) => parseHosts(m.toString()).forEach((h) => hosts.add(h)));
    socket.on('error', () => undefined);
    socket.send(probeXml(randomUUID()), 3702, '239.255.255.250');
    setTimeout(() => { socket.close(); bonjour.destroy(); resolve([...hosts]); }, ms);
  });
}

export async function register(app: FastifyInstance) {
  const { token } = openStore(app.dataDir);
  app.get('/api/discover', async (req, reply) => {
    if (!same(String(req.headers['x-gateway-token'] ?? ''), token))
      return reply.code(401).send({ ok: false, error: { code: 'not_paired' } });
    return { ok: true, data: (await scan()).map((host) => ({ host, candidates: rtspCandidates(host) })) };
  });
}
