import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { Flag } from '../lib/constants';
import { evaluateNetFlags, evaluatePassFlags, mergeResolutions } from '../lib/flags';
import { checkRequiredSlots, type SlotState } from '../lib/slots';
import type { WeighbridgeSettings } from '../lib/settings';
import { loadPasses, loadPurposes, type PassRow, type TransactionRow } from './common';

/**
 * Works the flags of every pass out again from what is stored (weights, plates, pictures, settings)
 * and keeps an earlier override only if the finding is exactly the same. Net flags live on the departure pass.
 */
export async function refreshFlags(tx: Executor, t: TransactionRow, settings: WeighbridgeSettings): Promise<PassRow[]> {
  const passes = await loadPasses(tx, t.id);
  if (passes.length === 0) return passes;
  const purposes = await loadPurposes(tx, t.stationId);
  const images = await rows<{ passId: string; slot: SlotState['slot']; hasImage: boolean; missingReason: string | null }>(tx, sql`
    SELECT i.pass_id AS "passId", i.slot, (i.evidence_id IS NOT NULL) AS "hasImage", i.missing_reason AS "missingReason"
    FROM weighbridge_pass_images i JOIN weighbridge_passes p ON p.id = i.pass_id WHERE p.transaction_id = ${t.id}::uuid`);
  const arrival = passes.find((p) => p.kind === 'arrival') ?? null;
  const departure = passes.find((p) => p.kind === 'departure') ?? null;
  const limits = { min: settings.minWeightKg, max: settings.maxWeightKg };

  for (const pass of passes) {
    const states: SlotState[] = images.filter((i) => i.passId === pass.id).map(({ slot, hasImage, missingReason }) => ({ slot, hasImage, missingReason }));
    const { missing } = checkRequiredSlots(states, settings, purposes);
    const fresh: Flag[] = evaluatePassFlags({
      kind: pass.kind, weightKg: pass.weightKg, weightSource: pass.weightSource, manualReason: pass.manualReason,
      plateFront: pass.plateFront, plateRear: pass.plateRear,
      arrivalPlates: pass.kind === 'departure' && arrival ? { front: arrival.plateFront, rear: arrival.plateRear } : null,
      missingSlots: missing, limits, plateThreshold: settings.plateThreshold, rules: settings.blockClose,
    });
    if (pass.kind === 'departure' && arrival && departure) fresh.push(...evaluateNetFlags(t.type, arrival.weightKg, departure.weightKg, settings.blockClose));
    const merged = mergeResolutions(fresh, pass.flags);
    if (JSON.stringify(merged) !== JSON.stringify(pass.flags)) {
      await tx.execute(sql`UPDATE weighbridge_passes SET flags = ${JSON.stringify(merged)}::jsonb WHERE id = ${pass.id}::uuid`);
      pass.flags = merged;
    }
  }
  return passes;
}
