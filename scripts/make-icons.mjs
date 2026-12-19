// Generates the PWA icons in public/icons/ from a simple vector mark (three rebar bars with ribs). No dependencies.
// To use the company logo instead: put square PNGs (192, 512 and a maskable 512 with 20% safe margin) in public/icons/
// with the same file names, and do not run this script again (see docs/PWA.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../public/icons/', import.meta.url));
const BG = [30, 77, 140]; // matches --primary
const FG = [255, 255, 255];
const RIB = [30, 77, 140];
const SS = 3; // supersampling per axis

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const inRound = (x, y, x0, y0, x1, y1, r) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= x0 && x <= x1 && y >= y0 && y <= y1;
};

/** Colour at (x, y) in 0..1 unit space, or null when transparent. `mark` is the mark's size (1 = full width). */
function sample(x, y, { maskable, mark }) {
  if (!maskable && !inRound(x, y, 0, 0, 1, 1, 0.22)) return null;
  const u = (x - 0.5) / mark + 0.5, v = (y - 0.5) / mark + 0.5; // mark space
  for (const cy of [0.31, 0.5, 0.69]) {
    if (inRound(u, v, 0.14, cy - 0.055, 0.86, cy + 0.055, 0.055)) {
      const phase = (u * 11 + (v - cy) * 5.5) % 1; // diagonal ribs
      return phase > 0.78 && u > 0.2 && u < 0.8 ? RIB : FG;
    }
  }
  return BG;
}

function render(size, opts) {
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, opts);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const i = (py * size + px) * 4;
    if (a) { buf[i] = Math.round(r / a); buf[i + 1] = Math.round(g / a); buf[i + 2] = Math.round(b / a); buf[i + 3] = Math.round((a / (SS * SS)) * 255); }
  }
  return png(size, buf);
}

mkdirSync(OUT, { recursive: true });
const files = [
  ['icon-192.png', 192, { maskable: false, mark: 0.78 }],
  ['icon-512.png', 512, { maskable: false, mark: 0.78 }],
  ['maskable-512.png', 512, { maskable: true, mark: 0.6 }],
  ['apple-touch-icon.png', 180, { maskable: true, mark: 0.7 }],
];
for (const [name, size, opts] of files) { writeFileSync(OUT + name, render(size, opts)); console.log('wrote public/icons/' + name); }
