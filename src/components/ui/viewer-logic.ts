export const MIN_SCALE = 1;
export const MAX_SCALE = 8;
export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number.isFinite(s) ? s : 1));

export interface Offset {
  x: number;
  y: number;
}
/** Keeps the zoomed picture covering the frame: at scale s it may move at most (s - 1) / 2 of the frame in each direction. */
export function clampOffset(o: Offset, scale: number, frame: { width: number; height: number }): Offset {
  const maxX = ((scale - 1) * frame.width) / 2;
  const maxY = ((scale - 1) * frame.height) / 2;
  return { x: Math.min(maxX, Math.max(-maxX, o.x)), y: Math.min(maxY, Math.max(-maxY, o.y)) };
}

/** New scale and offset after zooming to `next` around a point (relative to the frame centre), so that point stays put. */
export function zoomAround(scale: number, offset: Offset, next: number, point: Offset, frame: { width: number; height: number }) {
  const target = clampScale(next);
  const k = target / scale;
  const moved = { x: point.x - (point.x - offset.x) * k, y: point.y - (point.y - offset.y) * k };
  return { scale: target, offset: target === MIN_SCALE ? { x: 0, y: 0 } : clampOffset(moved, target, frame) };
}

export const wrapIndex = (i: number, n: number) => (n <= 0 ? 0 : ((i % n) + n) % n);
