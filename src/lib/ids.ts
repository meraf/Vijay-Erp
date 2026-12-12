let last = 0;
let seq = 0;

/** UUIDv7, monotonic within one runtime. Works on plain HTTP (uses getRandomValues only). */
export function newId(now: number = Date.now()): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  if (now > last) {
    last = now;
    seq = ((b[6]! & 0x07) << 8) | b[7]!;
  } else if (++seq > 0xfff) {
    last += 1;
    seq = 0;
  }
  let t = last;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = 0x70 | (seq >> 8);
  b[7] = seq & 0xff;
  b[8] = 0x80 | (b[8]! & 0x3f);
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
