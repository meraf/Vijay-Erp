import { existsSync, readdirSync, readFileSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';

declare module 'fastify' { interface FastifyInstance { dataDir: string } }

const env = process.env;
const origins = (env.GATEWAY_ORIGINS ?? 'http://localhost:3000').split(',').map((o) => o.trim().replace(/\/$/, ''));
const tls = env.GATEWAY_TLS_CERT && env.GATEWAY_TLS_KEY
  ? { cert: readFileSync(env.GATEWAY_TLS_CERT), key: readFileSync(env.GATEWAY_TLS_KEY) } : null;
const app = Fastify({ bodyLimit: 16_384, forceCloseConnections: true, ...(tls ? { https: tls } : {}) }) as unknown as FastifyInstance;
app.decorate('dataDir', env.GATEWAY_DATA_DIR ?? new URL('../data', import.meta.url).pathname);

app.addHook('onRequest', async (req, reply) => {
  const origin = req.headers.origin;
  if (origin) {
    if (!origins.includes(origin)) return reply.code(403).send({ ok: false, error: { code: 'origin_denied' } });
    reply.header('access-control-allow-origin', origin).header('vary', 'Origin')
      .header('access-control-allow-headers', 'content-type,x-gateway-token')
      .header('access-control-allow-methods', 'GET,POST,DELETE')
      .header('access-control-allow-private-network', 'true');
  }
  if (req.method === 'OPTIONS') return reply.code(204).send();
});
app.get('/health', async () => ({ ok: true, data: { status: 'up' } }));


const root = new URL('./modules/', import.meta.url);
for (const entry of readdirSync(root, { withFileTypes: true })) {
  const file = new URL(`${entry.name}/index.ts`, root);
  if (entry.isDirectory() && existsSync(file)) await (await import(file.href)).register(app);
}
const host = env.GATEWAY_HOST ?? '127.0.0.1';
await app.listen({ host, port: Number(env.GATEWAY_PORT ?? 4100) });
console.log(`Device gateway on ${tls ? 'https' : 'http'}://${host}:${env.GATEWAY_PORT ?? 4100}`);
