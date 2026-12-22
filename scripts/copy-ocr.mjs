import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

for (const d of ['core', 'lang', 'ort', 'models']) mkdirSync(`public/ocr/${d}`, { recursive: true });
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
for (const f of readdirSync('node_modules/tesseract.js-core'))
  if (/^tesseract-core.*\.(js|wasm)$/.test(f)) copyFileSync(`node_modules/tesseract.js-core/${f}`, `public/ocr/core/${f}`);
copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/ocr/lang/eng.traineddata.gz');
const ort = ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'];
for (const f of ort) copyFileSync(`node_modules/onnxruntime-web/dist/${f}`, `public/ocr/ort/${f}`);

// Plate models: downloaded at build time, checked against a fixed hash.
const BASE = 'https://github.com/ankandrew';
const models = {
  det: [`${BASE}/open-image-models/releases/download/assets/yolo-v9-t-384-license-plates-end2end.onnx`, '888397b96d761c89db40bc9c305838e8652660f5e282c2cadebbe8d2951a77a8'],
  ocr: [`${BASE}/cnn-ocr-lp/releases/download/arg-plates/cct_xs_v2_global.onnx`, '8031afb5fdc6b4d80462c9d542f1284ebd2cfddf5dbacd62609848d7e2855f44'],
};
const sha = (data) => createHash('sha256').update(data).digest('hex');
for (const [name, [url, hash]] of Object.entries(models)) {
  const path = `public/ocr/models/${name}.onnx`;
  if (existsSync(path) && sha(readFileSync(path)) === hash) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download ${url}: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha(data) !== hash) throw new Error(`Unexpected content at ${url}`);
  writeFileSync(path, data);
}

// What the service worker stores on the first visit; a changed hash downloads that file again.
const files = [
  'worker.min.js', 'core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js', 'lang/eng.traineddata.gz',
  ...ort.map((f) => `ort/${f}`), 'models/det.onnx', 'models/ocr.onnx',
];
writeFileSync('public/ocr/files.json', JSON.stringify(files.map((f) => ({ url: `/ocr/${f}`, revision: sha(readFileSync(`public/ocr/${f}`)) }))));
