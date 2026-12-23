// The plain-HTTP listener the terminals talk to. It serves /iclock only, apart from the camera API.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Devices } from './devices.ts';
import { ack, handshake, isSerial, parseAttlog } from './parser.ts';
import type { Queue } from './queue.ts';

const MAX_BODY = 1_048_576;

export interface AdmsOptions { queue: Queue; devices: Devices; dir: string; timeZoneMinutes: number | null; onQueued?: () => void }

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => { size += chunk.length; if (size <= MAX_BODY) chunks.push(chunk); });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createAdmsServer(o: AdmsOptions) {
  const reply = (res: ServerResponse, status: number, text: string) => {
    res.writeHead(status, { 'content-type': 'text/plain', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  };

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://adms');
    // Some firmware appends .aspx to every path.
    const path = url.pathname.replace(/\.aspx$/i, '');
    const serial = url.searchParams.get('SN');
    const body = await readBody(req);
    if (body === null) return reply(res, 413, 'ERROR');
    if (!['/iclock/cdata', '/iclock/getrequest', '/iclock/devicecmd', '/iclock/ping'].includes(path)) return reply(res, 404, 'ERROR');
    if (!isSerial(serial)) return reply(res, 400, 'ERROR');
    // An unregistered terminal gets no OK, so it keeps its records until an admin adds it.
    const device = o.devices.seen(serial);
    if (!device) return reply(res, 403, 'ERROR: unregistered device');

    if (path === '/iclock/cdata' && req.method === 'GET') return reply(res, 200, handshake(serial, device.stamp, o.timeZoneMinutes));
    if (path === '/iclock/cdata' && req.method === 'POST') {
      // OPERLOG and photo tables can carry names and fingerprint templates: acknowledged, never stored.
      if (url.searchParams.get('table') !== 'ATTLOG') return reply(res, 200, 'OK');
      const { punches, rejected, total } = parseAttlog(body);
      if (rejected.length) appendFileSync(join(o.dir, 'rejected.log'), rejected.map((l) => `${new Date().toISOString()}\t${serial}\t${l}\n`).join(''), { mode: 0o600 });
      o.queue.add(serial, punches); // on disk before the acknowledgement
      o.devices.stamp(serial, url.searchParams.get('Stamp') ?? '');
      reply(res, 200, ack(total));
      if (punches.length) o.onQueued?.();
      return;
    }
    return reply(res, 200, 'OK'); // no commands are ever sent to terminals
  }

  return createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(`ADMS request failed: ${error instanceof Error ? error.message : String(error)}`);
      if (!res.headersSent) reply(res, 500, 'ERROR'); // not acknowledged: the terminal resends
    });
  });
}
