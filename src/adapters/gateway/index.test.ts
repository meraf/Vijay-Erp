import { describe, expect, it, vi } from 'vitest';
import { createGatewayClient, stillUrl } from '.';

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('gateway client', () => {
  it('turns a preview URL into a still URL', () => {
    expect(stillUrl('http://pc:4100/api/cameras/a/stream.mjpeg?key=k')).toBe('http://pc:4100/api/cameras/a/snapshot.jpg?key=k');
    expect(stillUrl('http://cam/shot.jpg')).toBe('http://cam/shot.jpg');
  });
  it('sends the pairing token and unwraps data', async () => {
    const f = reply(200, { ok: true, data: [] });
    await expect(createGatewayClient('http://pc:4100/', 't', f).cameras()).resolves.toEqual([]);
    expect(f).toHaveBeenCalledWith('http://pc:4100/api/cameras', { headers: { 'x-gateway-token': 't' } });
  });
  it('keeps the gateway error code', async () => {
    const f = reply(422, { ok: false, error: { code: 'needs_login' } });
    await expect(createGatewayClient('http://pc', 't', f).probe({ url: 'rtsp://x' })).rejects.toMatchObject({ code: 'needs_login', status: 422 });
  });
  it('reports a stopped service', async () => {
    const f = vi.fn(async () => { throw new TypeError('refused'); });
    await expect(createGatewayClient('http://pc', 't', f).health()).rejects.toMatchObject({ code: 'gateway_offline' });
  });
});
