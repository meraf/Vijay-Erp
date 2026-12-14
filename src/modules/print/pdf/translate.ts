import { readFileSync } from 'node:fs';
import path from 'node:path';
import { IntlMessageFormat } from 'intl-messageformat';
import type { Locale } from '../lib/types';

export type Params = Record<string, string | number | boolean | Date>;
type Tree = { [key: string]: string | Tree };
const bundles = new Map<string, Tree>();

function bundle(locale: Locale, namespace: string) {
  const id = `${locale}/${namespace}`;
  let found = bundles.get(id);
  if (!found) {
    try {
      found = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', locale, `${namespace}.json`), 'utf8')) as Tree;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      found = {};
    }
    bundles.set(id, found);
  }
  return found;
}

function lookup(locale: Locale, key: string) {
  const [namespace = '', ...parts] = key.split('.');
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(namespace)) throw new Error(`invalid_message_key: ${key}`);
  let node: string | Tree | undefined = bundle(locale, namespace);
  for (const part of parts) node = typeof node === 'object' && Object.hasOwn(node, part) ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

/** Server-side translator over messages/<locale>/<namespace>.json. Falls back to English. */
export function pdfT(locale: Locale, key: string, params: Params = {}): string {
  const local = lookup(locale, key);
  const text = local ?? lookup('en', key);
  if (text === undefined) throw new Error(`missing_message: ${key}`);
  return String(new IntlMessageFormat(text, local === undefined ? 'en' : locale, undefined, { ignoreTag: true }).format(params));
}
