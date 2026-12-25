import { CAMERA_SLOTS, type CameraSlotKey } from '@/modules/cameras/lib/slots';
import type { PassKind, WeightSource } from './constants';
import { passSchema, weightString, type PassValues } from './schema';

export interface SlotShot {
  evidenceId?: string;
  missingReason?: string;
  plate?: { readingId: string; value: string };
  textReadingId?: string;
  weightReadingId?: string;
}
export interface PassDraft {
  transactionId: string;
  kind: PassKind;
  shots: Partial<Record<CameraSlotKey, SlotShot>>;
  scale?: { readingId: string; value: string };
  weightKg: string;
  manualReason?: string;
  canEnterManual: boolean;
  verified: boolean;
}
export type ConsoleError = 'console_weight_invalid' | 'console_manual_forbidden' | 'console_manual_reason' | 'console_camera_reason';
export type PassResult = { ok: true; body: PassValues } | { ok: false; code: ConsoleError; slot?: CameraSlotKey };

/** Turns what is on the console into the pass request. A weight with no scale reading is always manual. */
export function buildPass(draft: PassDraft): PassResult {
  const weight = weightString.safeParse(draft.weightKg);
  if (!weight.success) return { ok: false, code: 'console_weight_invalid' };
  const source: WeightSource = !draft.scale ? 'manual' : Number(draft.scale.value) === Number(weight.data) ? 'ocr' : 'ocr_corrected';
  const reason = draft.manualReason?.trim() ?? '';
  if (source === 'manual') {
    if (!draft.canEnterManual) return { ok: false, code: 'console_manual_forbidden' };
    if (reason.length < 3) return { ok: false, code: 'console_manual_reason' };
  }
  const blind = CAMERA_SLOTS.find((s) => !draft.shots[s]?.evidenceId && !draft.shots[s]?.missingReason?.trim());
  if (blind) return { ok: false, code: 'console_camera_reason', slot: blind };
  return {
    ok: true,
    body: passSchema.parse({
      transactionId: draft.transactionId,
      kind: draft.kind,
      weightKg: weight.data,
      weightSource: source,
      manualReason: source === 'manual' ? reason : null,
      scaleReadingId: draft.scale?.readingId ?? null,
      plateFront: draft.shots.front?.plate?.value ?? null,
      plateRear: draft.shots.rear?.plate?.value ?? null,
      verified: draft.verified,
      images: CAMERA_SLOTS.map((slot) => {
        const s = draft.shots[slot]!;
        return {
          slot,
          evidenceId: s.evidenceId ?? null,
          missingReason: s.evidenceId ? null : s.missingReason,
          plateReadingId: s.plate?.readingId || null,
          weightReadingId: s.weightReadingId ?? null,
          textReadingId: s.textReadingId ?? null,
        };
      }),
    }),
  };
}
