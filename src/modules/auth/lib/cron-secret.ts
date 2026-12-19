/** Constant-time string comparison (no early exit on the first differing character). */
export function safeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * Checks `Authorization: Bearer <secret>` (what Vercel Cron sends) or `X-Cron-Secret: <secret>` against the
 * configured secret. With no secret configured nothing is authorised, so the route stays closed by default.
 */
export function isCronAuthorized(headers: Pick<Headers, 'get'>, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  const bearer = headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const given = bearer ?? headers.get('x-cron-secret')?.trim();
  return !!given && safeEqual(given, secret);
}
