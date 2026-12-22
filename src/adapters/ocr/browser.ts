import { createWorker, PSM } from 'tesseract.js';
import type { RawRead, ReadRequest } from './index';
import { readPlateModel } from './plate-model';
import { binarize, cropBox } from './preprocess';

const WHITELIST = { plate: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', weight: '0123456789.', text: '' };

async function prepare({ image, roi }: ReadRequest) {
  const bitmap = await createImageBitmap(image);
  const box = cropBox(bitmap.width, bitmap.height, roi ?? undefined);
  const scale = Math.min(4, Math.max(1, 1000 / box.w));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.w * scale); canvas.height = Math.round(box.h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  binarize(data.data, canvas.width, canvas.height);
  ctx.putImageData(data, 0, 0);
  return canvas;
}

export async function readInBrowser(req: ReadRequest): Promise<RawRead> {
  if (req.kind === 'plate') {
    // If the model cannot run or sees no plate, Tesseract below still reads.
    const candidates = await readPlateModel(req).catch(() => []);
    if (candidates.length) return { engine: 'fast-alpr-web', engineVersion: 'cct-xs-v2', candidates };
  }
  const canvas = await prepare(req);
  const worker = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr/lang' });
  try {
    await worker.setParameters({ tessedit_char_whitelist: WHITELIST[req.kind], tessedit_pageseg_mode: req.kind === 'text' ? PSM.AUTO : PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(canvas);
    const text = data.text.trim();
    // A plate may span two lines: offer the joined form first, then each line.
    const lines = text.split('\n').filter(Boolean);
    const texts = [...new Set([req.kind === 'text' ? text : lines.join(''), ...lines])].filter(Boolean).slice(0, 20);
    return { engine: 'tesseract.js', engineVersion: '5', candidates: texts.map((t) => ({ text: t.slice(0, 100), confidence: data.confidence / 100 })) };
  } finally {
    await worker.terminate();
  }
}
