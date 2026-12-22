import { describe, expect, it } from 'vitest';
import { jpegSize } from './jpeg';

describe('jpegSize', () => {
  it('reads the frame size', () => {
    expect(jpegSize(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 1, 0, 2, 0, 3]))).toEqual({ width: 512, height: 256 });
  });
  it('rejects other bytes', () => expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull());
});
