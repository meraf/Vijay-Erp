// Shared by i18n-build.mjs, i18n-check.mjs and the tests. Pure apart from loadMessages().
import { readdirSync, readFileSync } from 'node:fs';

export const LOCALES = ['en', 'hi', 'am', 'om'];
const SCRIPT = { hi: /\p{Script=Devanagari}/u, am: /\p{Script=Ethiopic}/u };
const SCRIPT_NAME = { hi: 'Devanagari', am: 'Ethiopic' };

/** Latin words that may stay as they are in every language: units, codes, standards, proper nouns. */
export const ALLOWED_TOKENS = new Set(
  ['kg', 'g', 't', 'mt', 'm', 'mm', 'cm', 'km', 'l', 'ml', 'h', 'min', 'hr', 'pcs', 'tmt', 'bis', 'iso', 'astm', 'qr', 'pdf', 'csv', 'xlsx', 'xls', 'png', 'jpg', 'jpeg', 'ocr', 'id', 'uuid', 'url', 'api', 'ip', 'gps', 'utc', 'gst', 'vat', 'tin', 'erp', 'pwa', 'usb', 'rtsp', 'lan', 'wifi', 'sku', 'fe', 'mpa', 'n', 'mn', 'rs', 'etb', 'inr', 'usd', 'vijay', 'rebar', 'zpl', 'tdlib', 'sha', 'json', 'html', 'ok', 'no', 'a', 'b', 'c', 'x', 'am', 'pm', 'excel'].map((s) => s),
);
/** Keys whose value legitimately equals English (language names are written in their own language everywhere). */
const SAME_AS_EN_KEYS = [/^lang\.names\./, /^search\.languages\./, /^shell\.productName$/, /^print\.paper\.Letter$/, /^reports\.viewer\.excel$/];
const NO_SCRIPT_KEYS = [/^lang\.names\./, /^search\.languages\./, /^print\.paper\.Letter$/, /^reports\.viewer\.excel$/];

export function flatten(tree, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') out.push([prefix + key, value]);
    else if (value && typeof value === 'object' && !Array.isArray(value)) out.push(...flatten(value, `${prefix}${key}.`));
    else out.push([prefix + key, value]);
  }
  return out;
}

/** Reads messages/<locale>/<namespace>.json. The file name is the namespace. */
export function loadMessages(root, locales = LOCALES) {
  const data = {};
  for (const locale of locales) {
    data[locale] = {};
    let files = [];
    try {
      files = readdirSync(new URL(`${locale}/`, root)).filter((f) => f.endsWith('.json')).sort();
    } catch {
      continue;
    }
    for (const file of files) {
      const text = readFileSync(new URL(`${locale}/${file}`, root), 'utf8');
      try {
        data[locale][file.slice(0, -5)] = JSON.parse(text);
      } catch (error) {
        throw new Error(`messages/${locale}/${file}: invalid JSON (${error.message})`);
      }
    }
  }
  return data;
}

/** Strips ICU syntax (placeholders, plural/select markers) and returns the plain words that remain. */
function visibleLatinWords(text) {
  let depth = 0;
  let plain = '';
  for (const ch of text) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) plain += ch;
  }
  return plain.match(/\p{Script=Latin}+/gu) ?? [];
}

const isCodeLike = (word) => ALLOWED_TOKENS.has(word.toLowerCase()) || /^[A-Z0-9]{2,6}$/.test(word);
/** True when nothing in the text is a translatable word (only symbols, numbers, units, codes). */
export const needsNoTranslation = (text) => visibleLatinWords(text).every(isCodeLike);

export const placeholders = (text) => [...new Set([...text.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort().join(',');

function valuesFor(text) {
  const values = {};
  for (const m of text.matchAll(/\{(\w+)\s*(?:,\s*(plural|select|number|selectordinal))?[,}]/g)) {
    values[m[1]] = m[2] === 'plural' || m[2] === 'number' || m[2] === 'selectordinal' ? 2 : 'x';
  }
  return values;
}

/**
 * Returns a list of problem strings (empty = clean).
 * `IntlMessageFormat` is injected so the checks stay testable without the package.
 */
export function checkMessages(data, IntlMessageFormat, locales = LOCALES) {
  const problems = [];
  const flat = {};
  for (const locale of locales) {
    flat[locale] = new Map();
    for (const [namespace, tree] of Object.entries(data[locale] ?? {})) {
      for (const [key, value] of flatten(tree)) flat[locale].set(`${namespace}.${key}`, value);
    }
  }
  const english = flat.en;
  if (english.size === 0) problems.push('en: no messages found');

  for (const locale of locales.filter((l) => l !== 'en')) {
    for (const key of english.keys()) if (!flat[locale].has(key)) problems.push(`${locale}: missing key ${key}`);
    for (const key of flat[locale].keys()) if (!english.has(key)) problems.push(`${locale}: key ${key} does not exist in en`);
  }

  for (const locale of locales) {
    for (const [key, value] of flat[locale]) {
      if (typeof value !== 'string') {
        problems.push(`${locale}: ${key} is not a string`);
        continue;
      }
      if (value.trim() === '') {
        problems.push(`${locale}: ${key} is empty`);
        continue;
      }
      try {
        const formatted = String(new IntlMessageFormat(value, locale === 'om' ? 'en' : locale).format(valuesFor(value)));
        if (/[{}]/.test(formatted)) problems.push(`${locale}: ${key} leaves a brace in the output`);
      } catch (error) {
        problems.push(`${locale}: ${key} is not valid ICU (${error.message})`);
        continue;
      }
      if (locale === 'en') continue;
      const reference = english.get(key);
      if (typeof reference !== 'string') continue;
      if (placeholders(value) !== placeholders(reference)) {
        problems.push(`${locale}: ${key} has placeholders [${placeholders(value)}] but en has [${placeholders(reference)}]`);
      }
      if (SCRIPT[locale] && !SCRIPT[locale].test(value) && !needsNoTranslation(value) && !NO_SCRIPT_KEYS.some((r) => r.test(key))) {
        problems.push(`${locale}: ${key} has no ${SCRIPT_NAME[locale]} characters (untranslated?)`);
      }
      if (locale === 'om' && value === reference && !needsNoTranslation(value) && !SAME_AS_EN_KEYS.some((r) => r.test(key))) {
        problems.push(`om: ${key} is identical to en (untranslated?)`);
      }
    }
  }
  return problems;
}
