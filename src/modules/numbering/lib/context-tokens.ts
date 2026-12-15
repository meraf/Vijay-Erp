/**
 * Number formats with context tokens (Chapter 7). The Chapter 2 renderer in `template.ts` is untouched:
 * context tokens are replaced first, then the remaining template goes through `renderNumber` / `isValidTemplate`.
 *   {PRODUCT}  product code (batch numbers)      {SHIFT}  shift key (batch numbers)
 */
import { isValidTemplate, renderNumber, type ResetPolicy } from './template';

export const CONTEXT_TOKENS = ['PRODUCT', 'SHIFT'] as const;
export type ContextToken = (typeof CONTEXT_TOKENS)[number];
export type NumberContext = Partial<Record<Lowercase<ContextToken>, string>>;

const CONTEXT_PATTERN = /\{(PRODUCT|SHIFT)\}/g;
const MAX_LENGTH: Record<ContextToken, number> = { PRODUCT: 10, SHIFT: 4 };

/** Upper-case letters and digits only, so a context value can never inject a token or a separator. */
export function sanitizeContextValue(value: string, maxLength: number): string {
  return value.normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, maxLength);
}

/** Same rules as `isValidTemplate`, and {PRODUCT} / {SHIFT} are accepted anywhere. */
export function isValidContextTemplate(template: string, reset: ResetPolicy): boolean {
  return isValidTemplate(template.replace(CONTEXT_PATTERN, ''), reset);
}

export function templateTokens(template: string): ContextToken[] {
  return [...template.matchAll(CONTEXT_PATTERN)].map((m) => m[1] as ContextToken);
}

export function renderContextNumber(
  template: string,
  ctx: { seq: number | bigint; prefix?: string; at: Date; timeZone: string },
  context: NumberContext,
): string {
  const withContext = template.replace(CONTEXT_PATTERN, (_, token: ContextToken) => {
    const raw = context[token.toLowerCase() as Lowercase<ContextToken>];
    const value = raw === undefined ? '' : sanitizeContextValue(raw, MAX_LENGTH[token]);
    if (!value) throw new RangeError(`number_context_missing: ${token}`);
    return value;
  });
  return renderNumber(withContext, ctx);
}
