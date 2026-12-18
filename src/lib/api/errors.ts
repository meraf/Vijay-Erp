import { ZodError } from 'zod';

/** A business or protocol failure the client can translate: `<module>.errors.<code>` with `params` as ICU values. */
export class AppError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'AppError';
  }
}

export interface ErrorBody { code: string; params: Record<string, unknown> }
export interface MappedError { status: number; body: ErrorBody; /** true for failures we did not expect (logged with detail) */ unexpected: boolean }

/** Business codes are snake_case words. Database codes ("23505", "42P01") and network codes ("ECONNRESET") never match. */
const BUSINESS_CODE = /^[a-z][a-z0-9_]{0,63}$/;
const PG_MAP: Record<string, { status: number; code: string }> = {
  '23505': { status: 409, code: 'duplicate' },
  '23503': { status: 409, code: 'reference_violation' },
  '40001': { status: 503, code: 'try_again' },
  '40P01': { status: 503, code: 'try_again' },
};

function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && PG_MAP[code]) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/**
 * Turns anything thrown into the response envelope's error. Module errors (InventoryError, BatchError,
 * WeighbridgeError, PayrollError, FormulaError) are recognised by shape: a snake_case `code`, optional `params`
 * and optional numeric `status` (default 422).
 */
export function mapError(error: unknown): MappedError {
  if (error instanceof AppError) return { status: error.status, body: { code: error.code, params: error.params }, unexpected: false };
  if (error instanceof ZodError) {
    const issues = error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), code: i.code }));
    return { status: 400, body: { code: 'validation_failed', params: { issues } }, unexpected: false };
  }
  if (error instanceof Error) {
    const shaped = error as Error & { code?: unknown; params?: unknown; status?: unknown };
    if (typeof shaped.code === 'string' && BUSINESS_CODE.test(shaped.code)) {
      const params = shaped.params && typeof shaped.params === 'object' ? (shaped.params as Record<string, unknown>) : {};
      const status = typeof shaped.status === 'number' && shaped.status >= 400 && shaped.status < 600 ? shaped.status : 422;
      return { status, body: { code: shaped.code, params }, unexpected: false };
    }
  }
  const pg = pgCode(error);
  if (pg) return { status: PG_MAP[pg]!.status, body: { code: PG_MAP[pg]!.code, params: {} }, unexpected: false };
  return { status: 500, body: { code: 'internal_error', params: {} }, unexpected: true };
}

/** Safe description for logs: no query text, no parameters (drizzle puts both in `message`). */
export function describeError(error: unknown): { name: string; code?: string; message: string } {
  let deepest: unknown = error;
  for (let depth = 0; depth < 4 && deepest && typeof deepest === 'object' && (deepest as { cause?: unknown }).cause; depth++) deepest = (deepest as { cause: unknown }).cause;
  const e = deepest instanceof Error ? deepest : new Error(String(deepest));
  const code = (e as { code?: unknown }).code;
  return { name: e.name, ...(typeof code === 'string' ? { code } : {}), message: e.message.split(/\bparams?:/i)[0]!.slice(0, 300) };
}
