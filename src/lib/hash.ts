/** Web Crypto in Node 20+ and browsers. Browsers expose it only on HTTPS or localhost. */
export async function sha256Hex(data: string | Uint8Array | ArrayBuffer): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Deterministic JSON: sorted keys, undefined properties dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const s: string | undefined = JSON.stringify(value);
    if (s === undefined || (typeof value === 'number' && !Number.isFinite(value))) throw new TypeError('not_json');
    return s;
  }
  if ('toJSON' in value && typeof value.toJSON === 'function') return canonicalJson(value.toJSON());
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Links a record to the one before it: changing either changes the hash. */
export const hashChain = (prevHash: string, payload: unknown) => sha256Hex(canonicalJson([prevHash, payload]));
