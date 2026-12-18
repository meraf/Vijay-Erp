import { COMMON_PASSWORDS } from './common-passwords';

/** bcrypt only reads the first 72 bytes, so longer passwords would silently lose their tail. */
export const MAX_PASSWORD_BYTES = 72;
export const DEFAULT_MIN_PASSWORD_LENGTH = 10;
const COMMON = new Set(COMMON_PASSWORDS);

export type PasswordProblem =
  | { code: 'password_too_short'; params: { min: number } }
  | { code: 'password_too_long'; params: { max: number } }
  | { code: 'password_common'; params: Record<string, never> }
  | { code: 'password_repetitive'; params: Record<string, never> }
  | { code: 'password_contains_username'; params: Record<string, never> };

export interface PasswordContext { minLength?: number; username?: string | null; fullName?: string | null }

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** True for "aaaaaaaaaa", "abababababab" and "123123123123": one short unit repeated. */
const isRepetitive = (p: string) => /^(.{1,3}?)\1+$/su.test(p);

export function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase();
  return COMMON.has(lower) || COMMON.has(lower.replace(/[^a-z]+$/u, '')) || COMMON.has(lower.replace(/^[^a-z]+/u, ''));
}

/** Returns the first problem found, or null when the password is acceptable. */
export function checkPassword(password: string, context: PasswordContext = {}): PasswordProblem | null {
  const min = context.minLength ?? DEFAULT_MIN_PASSWORD_LENGTH;
  if ([...password].length < min) return { code: 'password_too_short', params: { min } };
  if (bytes(password) > MAX_PASSWORD_BYTES) return { code: 'password_too_long', params: { max: MAX_PASSWORD_BYTES } };
  if (isRepetitive(password)) return { code: 'password_repetitive', params: {} };
  if (isCommonPassword(password)) return { code: 'password_common', params: {} };
  const lower = password.toLowerCase();
  const name = context.username?.trim().toLowerCase();
  if (name && name.length >= 3 && lower.includes(name)) return { code: 'password_contains_username', params: {} };
  return null;
}
