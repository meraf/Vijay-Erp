import { DEFAULT_PURPOSES, SLOTS, type Purpose, type Slot } from './constants';

export type SlotPurposes = Record<Slot, Purpose>;
export const purposesOrDefault = (found: Partial<SlotPurposes>): SlotPurposes => ({ ...DEFAULT_PURPOSES, ...found });

export interface SlotRules { requireAllSlots: boolean; requireMinimumSlots: boolean }

/**
 * Slots that must have a picture (or a recorded reason why not).
 * All four when `requireAllSlots`; otherwise, with `requireMinimumSlots`, the scale display plus at least one plate camera.
 * "At least one plate camera" is returned as `plateAnyOf`: satisfied when any of them has a picture.
 */
export function requiredSlots(rules: SlotRules, purposes: SlotPurposes): { all: Slot[]; plateAnyOf: Slot[] } {
  if (rules.requireAllSlots) return { all: [...SLOTS], plateAnyOf: [] };
  if (!rules.requireMinimumSlots) return { all: [], plateAnyOf: [] };
  return { all: SLOTS.filter((s) => purposes[s] === 'scale_display'), plateAnyOf: SLOTS.filter((s) => purposes[s] === 'plate') };
}

export interface SlotState { slot: Slot; hasImage: boolean; missingReason: string | null }

/**
 * `unaccounted`: required slots with neither a picture nor a reason (the pass cannot be saved).
 * `missing`: required slots that rely on a recorded reason (the pass is saved and flagged).
 */
export function checkRequiredSlots(states: SlotState[], rules: SlotRules, purposes: SlotPurposes): { unaccounted: Slot[]; missing: Slot[] } {
  const need = requiredSlots(rules, purposes);
  const by = new Map(states.map((s) => [s.slot, s]));
  const unaccounted: Slot[] = [];
  const missing: Slot[] = [];
  const judge = (slot: Slot) => {
    const s = by.get(slot);
    if (s?.hasImage) return;
    if (s?.missingReason?.trim()) missing.push(slot);
    else unaccounted.push(slot);
  };
  need.all.forEach(judge);
  if (need.plateAnyOf.length > 0 && !need.plateAnyOf.some((slot) => by.get(slot)?.hasImage)) {
    // No plate picture at all: every plate slot needs its reason; one reason is enough to continue.
    const reasoned = need.plateAnyOf.filter((slot) => by.get(slot)?.missingReason?.trim());
    if (reasoned.length > 0) missing.push(...reasoned);
    else unaccounted.push(...need.plateAnyOf);
  }
  return { unaccounted, missing };
}
