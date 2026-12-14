import { cmp } from '@/lib/decimal';

export interface MinLevelSources {
  /** Rule row for this item, if one exists. */
  rule: { minLevel: string | null; isActive: boolean } | null;
  itemMin: string | null;
  defaultRule: { minLevel: string | null; isActive: boolean } | null;
}
/** Item rule, then the item's own minimum, then the default rule. An inactive item rule mutes the item. */
export function effectiveMinLevel({ rule, itemMin, defaultRule }: MinLevelSources): string | null {
  if (rule) {
    if (!rule.isActive) return null;
    if (rule.minLevel !== null) return rule.minLevel;
  }
  if (itemMin !== null) return itemMin;
  return defaultRule?.isActive && defaultRule.minLevel !== null ? defaultRule.minLevel : null;
}
/** A breach starts when stock falls below the minimum and ends when it is back at or above it. */
export function lowStockTransition(onHand: string, min: string | null, breached: boolean): 'enter' | 'clear' | 'none' {
  const below = min !== null && cmp(onHand, min) < 0;
  return below && !breached ? 'enter' : !below && breached ? 'clear' : 'none';
}
export const stockLevel = (onHand: string, min: string | null): 'ok' | 'low' | 'out' =>
  cmp(onHand, '0') <= 0 ? 'out' : min !== null && cmp(onHand, min) < 0 ? 'low' : 'ok';
