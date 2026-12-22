import { expect, it } from 'vitest';
import { binarize, cropBox } from './preprocess';

it('clamps the crop to the frame', () => expect(cropBox(100, 50, { x: 0.5, y: 0.5, w: 1, h: 1 })).toEqual({ x: 50, y: 25, w: 50, h: 25 }));
it('turns a dark mark black and the background white', () => {
  const px = new Uint8ClampedArray(9 * 4).fill(200);
  px.set([20, 20, 20, 255], 16);
  binarize(px, 3, 3);
  expect([px[16], px[0]]).toEqual([0, 255]);
});
