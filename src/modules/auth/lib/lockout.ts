export interface LockoutPolicy { maxAttempts: number; lockoutMinutes: number }

export const isLocked = (lockedUntil: Date | null | undefined, now: Date) => lockedUntil != null && lockedUntil.getTime() > now.getTime();

/** State after one more wrong password. The counter restarts when the lock is set so the next window gets a full allowance. */
export function afterFailure(failedAttempts: number, now: Date, policy: LockoutPolicy): { failedAttempts: number; lockedUntil: Date | null } {
  const next = failedAttempts + 1;
  if (next >= policy.maxAttempts) return { failedAttempts: 0, lockedUntil: new Date(now.getTime() + policy.lockoutMinutes * 60_000) };
  return { failedAttempts: next, lockedUntil: null };
}
