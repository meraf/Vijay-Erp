import { describe, expect, it, vi } from 'vitest';
import { checkWorker, readOnWorker } from '@/adapters/ocr/worker';
import { fitWithin, ocrErrorKey } from '../lib/lab';
import { clientOcrConfig, forwardableForm, proxyHealth, proxyRead, type WorkerEnv } from './worker-proxy';

const env: WorkerEnv = { OCR_DRIVER: 'worker', OCR_WORKER_ACCESS: 'server', OCR_WORKER_URL: 'http://ocr:8090/', OCR_WORKER_TOKEN: 'secret-token-123456' };
const read = { engine: 'seven-segment', engineVersion: '1', candidates: [{ text: '18250', confidence: 0.98 }] };
const reply = (status: number, body: unknown) => vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(body, { status }));
const form = (kind = 'weight') => {
  const f = new FormData();
  f.set('file', new Blob(['x'], { type: 'image/jpeg' }), 'a.jpg');
  f.set('kind', kind);
  f.set('other', 'dropped');
  return f;
};

describe('ocr worker proxy', () => {
  it('keeps the address and token on the server in server mode', () => {
    expect(clientOcrConfig(env)).toEqual({ driver: 'worker', workerAccess: 'server', workerConfigured: true });
    expect(clientOcrConfig({ ...env, OCR_WORKER_ACCESS: 'browser' })).toMatchObject({ workerUrl: env.OCR_WORKER_URL, workerToken: env.OCR_WORKER_TOKEN });
  });

  it('forwards known fields with the bearer token', async () => {
    const f = reply(200, read);
    await expect(proxyRead(form(), env, f)).resolves.toEqual(read);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('http://ocr:8090/read');
    expect(init!.headers).toEqual({ Authorization: 'Bearer secret-token-123456' });
    expect((init!.body as FormData).has('other')).toBe(false);
  });

  it('rejects bad input and maps worker failures without ever answering 401', async () => {
    expect(() => forwardableForm(form('face'))).toThrow('invalid_upload');
    expect(() => forwardableForm(null)).toThrow('invalid_upload');
    await expect(proxyRead(form(), env, reply(401, {}))).rejects.toMatchObject({ code: 'worker_unauthorized', status: 502 });
    await expect(proxyRead(form(), env, reply(503, {}))).rejects.toMatchObject({ code: 'worker_busy' });
    await expect(proxyRead(form(), env, reply(200, { nonsense: true }))).rejects.toMatchObject({ code: 'worker_unavailable' });
    await expect(proxyRead(form(), { ...env, OCR_WORKER_URL: undefined }, reply(200, read))).rejects.toMatchObject({ code: 'worker_not_configured' });
  });

  it('reports health, including a wrong token', async () => {
    const body = { ok: true, engine: 'paddle', engineVersion: '2.10' };
    await expect(proxyHealth(env, reply(200, { ...body, auth: 'ok' }))).resolves.toMatchObject({ status: 'ok', engine: 'paddle' });
    await expect(proxyHealth(env, reply(200, { ...body, auth: 'rejected' }))).resolves.toMatchObject({ status: 'unauthorized' });
    await expect(proxyHealth({ ...env, OCR_WORKER_URL: undefined })).resolves.toEqual({ status: 'not_configured' });
    await expect(checkWorker('http://ocr', 't', vi.fn(async () => { throw new TypeError('down'); }))).resolves.toEqual({ status: 'unreachable' });
  });

  it('refuses a direct read without an address', async () => {
    await expect(readOnWorker({ image: new Blob(['x']), kind: 'plate' }, { driver: 'worker', workerAccess: 'browser' })).rejects.toMatchObject({ code: 'worker_not_configured' });
  });

  it('has lab helpers', () => {
    expect(ocrErrorKey('worker_busy')).toBe('errors.worker_busy');
    expect(ocrErrorKey(null)).toBe('errors.read_failed');
    expect(fitWithin(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 });
    expect(fitWithin(640, 360, 1920)).toEqual({ width: 640, height: 360 });
  });
});
