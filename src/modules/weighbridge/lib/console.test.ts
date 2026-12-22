import { describe, expect, it } from 'vitest';
import { newId } from '@/lib/ids';
import { buildPass, type PassDraft } from './console';

const shot = () => ({ evidenceId: newId() });
const draft = (over: Partial<PassDraft> = {}): PassDraft => ({
  transactionId: newId(), kind: 'arrival', weightKg: '12500', canEnterManual: true, verified: false,
  shots: { front: shot(), rear: shot(), middle: shot(), fourth: shot() },
  scale: { readingId: newId(), value: '12500.000' }, ...over,
});

describe('buildPass', () => {
  it('marks the weight source', () => {
    expect(buildPass(draft())).toMatchObject({ body: { weightSource: 'ocr' } });
    expect(buildPass(draft({ weightKg: '12600' }))).toMatchObject({ body: { weightSource: 'ocr_corrected' } });
  });
  it('guards manual weight', () => {
    expect(buildPass(draft({ scale: undefined, canEnterManual: false }))).toMatchObject({ code: 'console_manual_forbidden' });
    expect(buildPass(draft({ scale: undefined }))).toMatchObject({ code: 'console_manual_reason' });
    expect(buildPass(draft({ scale: undefined, manualReason: 'display off' }))).toMatchObject({ body: { weightSource: 'manual' } });
  });
  it('needs an image or a reason for every camera', () => {
    expect(buildPass(draft({ shots: { front: shot() } }))).toMatchObject({ code: 'console_camera_reason', slot: 'rear' });
  });
  it('rejects a bad weight', () => {
    expect(buildPass(draft({ weightKg: '0' }))).toMatchObject({ code: 'console_weight_invalid' });
  });
});
