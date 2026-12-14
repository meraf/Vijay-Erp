import { cmp, sub, toDb } from '@/lib/decimal';
import type { NegativePolicy } from './types';

export type NegativeOutcome = { outcome: 'ok' | 'warn' | 'deny'; balanceAfter: string };

/** What the negative-stock policy says about taking `quantity` out of `onHand`. */
export function checkNegativeStock(policy: NegativePolicy, onHand: string, quantity: string): NegativeOutcome {
  const balanceAfter = toDb(sub(onHand, quantity));
  if (cmp(balanceAfter, '0') >= 0) return { outcome: 'ok', balanceAfter };
  return { outcome: policy === 'deny' ? 'deny' : policy === 'warn' ? 'warn' : 'ok', balanceAfter };
}
