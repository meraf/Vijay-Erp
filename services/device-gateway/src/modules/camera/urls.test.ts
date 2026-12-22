import { describe, expect, it } from 'vitest';
import { backoff, cameraUrl, splitFrames } from './urls.ts';

describe('camera helpers', () => {
  it('accepts network URLs only and encodes the login', () => {
    expect(() => cameraUrl('file:///etc/passwd')).toThrow('invalid_url');
    expect(cameraUrl('rtsp://10.0.0.2/a', 'admin', 'p@ss')).toBe('rtsp://admin:p%40ss@10.0.0.2/a');
  });
  it('splits frames and keeps the partial tail', () => {
    const r = splitFrames(Buffer.from([0, 0xff, 0xd8, 1, 0xff, 0xd9, 0xff, 0xd8, 2]));
    expect(r.frames).toHaveLength(1);
    expect([...r.rest]).toEqual([0xff, 0xd8, 2]);
  });
  it('caps backoff', () => expect([backoff(0), backoff(2), backoff(20)]).toEqual([1000, 4000, 30000]));
});
