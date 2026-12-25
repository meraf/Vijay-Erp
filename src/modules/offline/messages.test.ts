import { readFileSync } from 'node:fs';
import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';

type Tree = { [key: string]: string | Tree };
const load = (locale: string, namespace: string) =>
  JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${namespace}.json`, import.meta.url), 'utf8')) as Tree;
const flatten = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`)));
const values = { limit: 500, count: 2, time: 'T', used: 'U', total: 'V', percent: 5, page: 1, number: 7, name: 'N', size: 16, local: 'L', remote: 'R', format: 'PDF' };
const script: Record<string, RegExp> = { hi: /\p{Script=Devanagari}/u, am: /\p{Script=Ethiopic}/u };

describe.each(['offline', 'sync', 'pdf', 'reports'])('%s messages', (namespace) => {
  const english = new Map(flatten(load('en', namespace)));
  it.each(['hi', 'am', 'om'])('%s matches English keys, is translated and parses', (locale) => {
    const entries = flatten(load(locale, namespace));
    expect(entries.map(([key]) => key)).toEqual([...english.keys()]);
    for (const [key, text] of entries) {
      expect(text.trim(), key).not.toBe('');
      // "Excel" is a product name and stays as it is in every language.
      const properNoun = /^viewer\.(excel|pdf|csv)$/.test(key) || /^[A-Za-z]{1,4}$/.test(english.get(key) ?? ''); // product names and unit symbols (kg, t, pcs) stay Latin
      if (!properNoun) expect(text, key).not.toBe(english.get(key));
      if (script[locale] && !properNoun) expect(text, key).toMatch(script[locale]!);
      const out = String(new IntlMessageFormat(text, locale === 'om' ? 'en' : locale).format({ ...Object.fromEntries([...text.matchAll(/\{(\w+)/g)].map((m) => [m[1]!, 'x'])), ...values }));
      expect(out, key).not.toMatch(/[{}]/);
    }
  });
});
