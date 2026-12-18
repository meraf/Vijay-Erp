const SECRET_KEY = /pass|token|secret|authorization|cookie|key|hash|otp/i;

/** Copy of `value` with every secret-looking field replaced, safe to print. Depth and size are bounded. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== 'object') return typeof value === 'string' && value.length > 200 ? `${value.slice(0, 200)}...` : value;
  if (depth >= 4) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redact(v, depth + 1)]));
}

export interface RequestLog {
  requestId: string;
  method: string;
  route: string;
  status: number;
  ms: number;
  userId: string | null;
  code?: string;
  replay?: boolean;
  error?: { name: string; code?: string; message: string };
}

/** One JSON line per request. Bodies, headers and cookies are never logged. */
export function logRequest(entry: RequestLog): void {
  const level = entry.status >= 500 ? 'error' : entry.status >= 400 ? 'warn' : 'info';
  if (process.env.NODE_ENV === 'test') return;
  const line = JSON.stringify({ level, at: new Date().toISOString(), ...(redact(entry) as object) });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
}
