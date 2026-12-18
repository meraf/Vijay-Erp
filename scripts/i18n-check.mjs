// Fails (exit 1) on key mismatch, empty values, invalid ICU, placeholder differences, untranslated hi/am/om strings.
import { IntlMessageFormat } from 'intl-messageformat';
import { LOCALES, checkMessages, flatten, loadMessages } from './lib/i18n-core.mjs';

let data;
try {
  data = loadMessages(new URL('../messages/', import.meta.url));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const problems = checkMessages(data, IntlMessageFormat);
const count = Object.entries(data.en).reduce((n, [, tree]) => n + flatten(tree).length, 0);
if (problems.length > 0) {
  for (const problem of problems.slice(0, 200)) console.error(problem);
  if (problems.length > 200) console.error(`... and ${problems.length - 200} more`);
  console.error(`i18n:check failed with ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`i18n:check ok: ${count} keys x ${LOCALES.length} languages, ${Object.keys(data.en).length} namespaces`);
