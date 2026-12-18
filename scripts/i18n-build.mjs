// Merges messages/<locale>/<namespace>.json into src/i18n/generated/<locale>.json (namespace = file name = top-level key).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { LOCALES, loadMessages } from './lib/i18n-core.mjs';

const messagesRoot = new URL('../messages/', import.meta.url);
const outDir = new URL('../src/i18n/generated/', import.meta.url);
mkdirSync(outDir, { recursive: true });

let data;
try {
  data = loadMessages(messagesRoot);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

let written = 0;
for (const locale of LOCALES) {
  const namespaces = Object.keys(data[locale]).sort();
  if (namespaces.length === 0) {
    console.error(`messages/${locale}: no namespace files found`);
    process.exit(1);
  }
  const merged = Object.fromEntries(namespaces.map((ns) => [ns, data[locale][ns]]));
  const body = `${JSON.stringify(merged)}\n`;
  const file = new URL(`${locale}.json`, outDir);
  if (existsSync(file) && readFileSync(file, 'utf8') === body) continue; // unchanged: do not retrigger the dev server
  writeFileSync(file, body);
  written += 1;
}
console.log(`i18n: ${LOCALES.length} locales, ${written} file(s) updated`);
