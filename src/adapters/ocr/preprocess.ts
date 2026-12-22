export interface Roi { x: number; y: number; w: number; h: number }
export const cropBox = (width: number, height: number, roi: Roi = { x: 0, y: 0, w: 1, h: 1 }) => {
  const x = Math.min(width - 1, Math.round(roi.x * width)), y = Math.min(height - 1, Math.round(roi.y * height));
  return { x, y, w: Math.max(1, Math.min(width - x, Math.round(roi.w * width))), h: Math.max(1, Math.min(height - y, Math.round(roi.h * height))) };
};
/** Grayscale, contrast stretch, then local-mean threshold. Rewrites RGBA in place. */
export function binarize(px: Uint8ClampedArray, w: number, h: number, radius = 15, bias = 8): void {
  const g = new Uint8ClampedArray(w * h);
  let lo = 255, hi = 0;
  for (let i = 0; i < g.length; i++) {
    const v = (g[i] = 0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
    const i = y * w + x;
    g[i] = hi > lo ? ((g[i]! - lo) * 255) / (hi - lo) : g[i]!;
    row += g[i]!;
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1), y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    const at = (a: number, b: number) => sum[b * (w + 1) + a]!;
    const mean = (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0));
    const v = g[y * w + x]! < mean - bias ? 0 : 255;
    px.set([v, v, v, 255], (y * w + x) * 4);
  }
}
