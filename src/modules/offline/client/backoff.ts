/** Exponential backoff with jitter: between half and all of the exponential step. */
export function backoffMs(attempt: number, random: () => number = Math.random, base = 2000, cap = 300_000) {
  const step = Math.min(cap, base * 2 ** Math.max(0, attempt - 1));
  return Math.round(step / 2 + random() * (step / 2));
}
