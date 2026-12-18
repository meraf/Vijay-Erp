import { newId } from '@/lib/ids';

/** What `apiFetch` throws for every failure: a server error envelope, or `network_error` / `bad_response`. */
export class ApiError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 0) {
    super(code);
    this.name = 'ApiError';
  }
  /** The request may not have reached the server at all. */
  get unreachable() { return this.code === 'network_error'; }
}

type Primitive = string | number | boolean | null | undefined;
export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, Primitive | readonly Primitive[]>;
  signal?: AbortSignal;
  /** Send this X-Client-Mutation-Id (online writes that may be retried). `true` makes a new one. */
  mutationId?: string | true;
  headers?: Record<string, string>;
}

export const UNAUTHORIZED_EVENT = 'rebar:unauthorized';

function withQuery(url: string, query: ApiFetchOptions['query']): string {
  if (!query) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined && v !== null && v !== '') search.append(key, String(v));
  }
  const text = search.toString();
  return text ? `${url}${url.includes('?') ? '&' : '?'}${text}` : url;
}

/**
 * Calls an `apiRoute` and returns its `data`, or throws `ApiError`. Cookies travel with the call. A 401 also fires
 * a `rebar:unauthorized` window event so the app shell can send the user to the sign-in page.
 */
export async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.mutationId) headers['X-Client-Mutation-Id'] = options.mutationId === true ? newId() : options.mutationId;
  let response: Response;
  try {
    response = await fetch(withQuery(url, options.query), {
      method, headers, credentials: 'same-origin', signal: options.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network_error');
  }
  let envelope: { ok?: boolean; data?: T; error?: { code?: string; params?: Record<string, unknown> } };
  try {
    envelope = await response.json();
  } catch {
    throw new ApiError('bad_response', {}, response.status);
  }
  if (envelope.ok === true) return envelope.data as T;
  const code = envelope.error?.code ?? 'bad_response';
  if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  throw new ApiError(code, envelope.error?.params ?? {}, response.status);
}
