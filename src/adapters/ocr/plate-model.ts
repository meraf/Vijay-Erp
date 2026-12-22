/* eslint-disable @typescript-eslint/no-explicit-any -- onnxruntime-web is loaded as a script, without types */
/** The worker's fast-alpr models, run in the browser with onnxruntime-web. Files come from /ocr/ (stored by the service worker). */
import type { Candidate, ReadRequest } from './index';
import { cropBox } from './preprocess';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_', SLOTS = 10, SIZE = 384;

let loading: Promise<{ ort: any; det: any; ocr: any }> | null = null;

function load() {
  loading ??= (async () => {
    const w = window as any;
    if (!w.ort) await new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/ocr/ort/ort.wasm.min.js';
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); reject(new Error('ort_load_failed')); };
      document.head.append(s);
    });
    const ort = w.ort;
    ort.env.wasm.wasmPaths = '/ocr/ort/';
    ort.env.wasm.numThreads = 1;
    const [det, ocr] = await Promise.all(['det', 'ocr'].map((n) => ort.InferenceSession.create(`/ocr/models/${n}.onnx`)));
    return { ort, det, ocr };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

const context = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

export async function readPlateModel({ image, roi }: ReadRequest): Promise<Candidate[]> {
  const { ort, det, ocr } = await load();
  const bmp = await createImageBitmap(image);
  try {
    const area = cropBox(bmp.width, bmp.height, roi ?? undefined);
    const r = Math.min(SIZE / area.w, SIZE / area.h);
    const nw = Math.round(area.w * r), nh = Math.round(area.h * r), dx = (SIZE - nw) / 2, dy = (SIZE - nh) / 2;
    const box = context(SIZE, SIZE);
    box.fillStyle = 'rgb(114,114,114)';
    box.fillRect(0, 0, SIZE, SIZE);
    box.drawImage(bmp, area.x, area.y, area.w, area.h, Math.round(dx - 0.1), Math.round(dy - 0.1), nw, nh);
    const px = box.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE;
    const input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = px[i * 4 + c]! / 255;
    const found = (await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) }))[det.outputNames[0]];
    const rows: number[][] = [];
    for (let i = 0; i < found.dims[0]; i++) rows.push(Array.from(found.data.slice(i * 7, i * 7 + 7) as Float32Array));
    const out: Candidate[] = [];
    for (const row of rows.filter((v) => v[6]! >= 0.4).sort((a, b) => b[6]! - a[6]!).slice(0, 3)) {
      const x1 = Math.max(0, (row[1]! - dx) / r), y1 = Math.max(0, (row[2]! - dy) / r);
      const x2 = Math.min(area.w, (row[3]! - dx) / r), y2 = Math.min(area.h, (row[4]! - dy) / r);
      if (x2 - x1 < 2 || y2 - y1 < 2) continue;
      const crop = context(128, 64);
      crop.drawImage(bmp, area.x + x1, area.y + y1, x2 - x1, y2 - y1, 0, 0, 128, 64);
      const rgba = crop.getImageData(0, 0, 128, 64).data;
      const rgb = new Uint8Array(128 * 64 * 3);
      for (let i = 0; i < 128 * 64; i++) rgb.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
      const res = await ocr.run({ [ocr.inputNames[0]]: new ort.Tensor('uint8', rgb, [1, 64, 128, 3]) });
      const probs = res.plate.data as Float32Array;
      const chars: { char: string; confidence: number }[] = [];
      for (let s = 0; s < SLOTS; s++) {
        const slot = probs.subarray(s * ALPHABET.length, (s + 1) * ALPHABET.length);
        let best = 0;
        for (let k = 1; k < slot.length; k++) if (slot[k]! > slot[best]!) best = k;
        if (ALPHABET[best] !== '_') chars.push({ char: ALPHABET[best]!, confidence: Math.min(1, slot[best]!) });
      }
      if (!chars.length) continue;
      out.push({
        text: chars.map((c) => c.char).join(''),
        confidence: chars.reduce((sum, c) => sum + c.confidence, 0) / chars.length,
        characters: chars,
        bbox: { x: (area.x + x1) / bmp.width, y: (area.y + y1) / bmp.height, w: (x2 - x1) / bmp.width, h: (y2 - y1) / bmp.height },
      });
    }
    return out;
  } finally {
    bmp.close();
  }
}
