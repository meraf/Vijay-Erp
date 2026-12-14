// Renders the self-test document in every language with 1 and 2 copies: npm run pdf:selftest
import { mkdirSync, writeFileSync } from 'node:fs';
import { serverEnv } from '@/config/env';
import { SelfTestDocument, selfTestOptions } from '@/modules/print/pdf';
import { LOCALES, renderPdf } from '@/modules/print/server';

try {
  process.loadEnvFile('.env');
} catch {
  // The .env file is optional.
}
const directory = '.data/selftest';
mkdirSync(directory, { recursive: true });
const url = serverEnv().PUBLIC_BASE_URL;

for (const locale of LOCALES) {
  for (const copies of [1, 2] as const) {
    const started = Date.now();
    const pdf = await renderPdf(<SelfTestDocument url={url} />, { ...selfTestOptions(locale), locale, copies });
    const file = `${directory}/selftest-${locale}-${copies}.pdf`;
    writeFileSync(file, pdf);
    console.log(`${file}  ${Math.round(pdf.length / 1024)} KB  ${Date.now() - started} ms`);
  }
}
