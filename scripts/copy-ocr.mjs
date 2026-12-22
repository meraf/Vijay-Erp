import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';

mkdirSync('public/ocr/core', { recursive: true });
mkdirSync('public/ocr/lang', { recursive: true });
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
for (const f of readdirSync('node_modules/tesseract.js-core'))
  if (/^tesseract-core.*\.(js|wasm)$/.test(f)) copyFileSync(`node_modules/tesseract.js-core/${f}`, `public/ocr/core/${f}`);
copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/ocr/lang/eng.traineddata.gz');
