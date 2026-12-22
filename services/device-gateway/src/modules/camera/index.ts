import { createHash, createHmac } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { same } from '../../security.ts';
import { openStore, type Saved } from './store.ts';
import { Stream } from './stream.ts';
import { cameraUrl } from './urls.ts';

export async function register(app: FastifyInstance) {
  const store = openStore(app.dataDir);
  if (store.first) console.log(`Pairing token: ${store.token}`);
  const events = new EventEmitter().setMaxListeners(50);
  const streams = new Map<string, Stream>();
  let cameras = store.load();

  const mediaKey = (id: string) => createHmac('sha256', store.token).update(id).digest('hex');
  const view = (req: FastifyRequest, c: Saved) => {
    const base = `${req.protocol}://${req.headers.host}/api/cameras/${c.id}`;
    const q = `?key=${mediaKey(c.id)}`;
    return { id: c.id, name: c.name, fingerprint: `gateway:${c.id}`, streamUrl: `${base}/stream.mjpeg${q}`, snapshotUrl: `${base}/snapshot.jpg${q}` };
  };
  const paired = (req: FastifyRequest) => same(String(req.headers['x-gateway-token'] ?? ''), store.token);
  const fail = (reply: FastifyReply, status: number, code: string) => reply.code(status).send({ ok: false, error: { code } });
  const watch = (id: string, stream: Stream) => {
    stream.on('up', () => events.emit('event', 'changed', { id, online: true }));
    stream.on('down', () => events.emit('event', 'lost', { id }));
    streams.set(id, stream);
    return stream;
  };
  for (const c of cameras) watch(c.id, new Stream(c.url));

  const media = (req: FastifyRequest): Stream | undefined => {
    const { id } = req.params as { id: string };
    const { key = '' } = req.query as { key?: string };
    return paired(req) || same(String(key), mediaKey(id)) ? streams.get(id) : undefined;
  };

  app.get('/api/cameras', async (req, reply) =>
    paired(req) ? { ok: true, data: cameras.map((c) => view(req, c)) } : fail(reply, 401, 'not_paired'));

  app.post('/api/cameras/probe', async (req, reply) => {
    if (!paired(req)) return fail(reply, 401, 'not_paired');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = (k: string) => (typeof body[k] === 'string' ? (body[k] as string).slice(0, 500) : '');
    let url: string;
    try { url = cameraUrl(text('url'), text('username'), text('password')); } catch { return fail(reply, 400, 'invalid_url'); }
    const bare = new URL(url); bare.username = ''; bare.password = '';
    const id = createHash('sha256').update(bare.href).digest('hex').slice(0, 16);
    const stream = new Stream(url);
    const frame = await stream.snapshot(10_000);
    stream.stop();
    if (!frame) return stream.unauthorized ? fail(reply, 422, 'needs_login') : fail(reply, 422, 'unreachable');
    const camera = { id, url, name: text('name') || bare.hostname };
    cameras = [...cameras.filter((c) => c.id !== id), camera];
    store.save(cameras);
    streams.get(id)?.stop();
    watch(id, stream);
    events.emit('event', 'found', { id });
    return { ok: true, data: view(req, camera) };
  });

  app.delete('/api/cameras/:id', async (req, reply) => {
    if (!paired(req)) return fail(reply, 401, 'not_paired');
    const { id } = req.params as { id: string };
    streams.get(id)?.stop(); streams.delete(id);
    cameras = cameras.filter((c) => c.id !== id);
    store.save(cameras);
    events.emit('event', 'lost', { id });
    return { ok: true, data: null };
  });

  app.get('/api/cameras/:id/snapshot.jpg', async (req, reply) => {
    const stream = media(req);
    if (!stream) return fail(reply, 404, 'not_found');
    const jpeg = await stream.snapshot();
    return jpeg ? reply.header('cache-control', 'no-store').type('image/jpeg').send(jpeg) : fail(reply, 503, 'unreachable');
  });

  const hold = (req: FastifyRequest, reply: FastifyReply, type: string) => {
    reply.hijack();
    reply.raw.writeHead(200, { ...(reply.getHeaders() as Record<string, string>), 'content-type': type, 'cache-control': 'no-store' });
    return (stop: () => void) => req.raw.socket.once('close', stop);
  };

  app.get('/api/cameras/:id/stream.mjpeg', (req, reply) => {
    const stream = media(req);
    if (!stream) return void fail(reply, 404, 'not_found');
    const onClose = hold(req, reply, 'multipart/x-mixed-replace; boundary=frame');
    const send = (jpeg: Buffer) => {
      if (reply.raw.writableNeedDrain) return;
      reply.raw.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`);
      reply.raw.write(jpeg);
      reply.raw.write('\r\n');
    };
    stream.on('frame', send);
    const release = stream.acquire();
    onClose(() => { stream.off('frame', send); release(); });
  });

  // EventSource cannot send headers, so the token travels as a query parameter
  app.get('/events', (req, reply) => {
    const { token = '' } = req.query as { token?: string };
    if (!paired(req) && !same(String(token), store.token)) return void fail(reply, 401, 'not_paired');
    const onClose = hold(req, reply, 'text/event-stream');
    reply.raw.write(': connected\n\n');
    const send = (name: string, data: unknown) => reply.raw.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    const beat = setInterval(() => reply.raw.write(': beat\n\n'), 25_000);
    events.on('event', send);
    onClose(() => { clearInterval(beat); events.off('event', send); });
  });

  app.addHook('onClose', async () => streams.forEach((s) => s.stop()));
}
