import { describe, expect, it } from 'vitest';
import { buildPass, type PassDraft } from './console';
import { deriveStep, type FlowInput } from './flow';
import { matchOpenTransaction } from './match';

const id = '0198f000-0000-7000-8000-000000000001';
const shots = { front: { evidenceId: id }, rear: { evidenceId: id }, middle: { evidenceId: id }, fourth: { evidenceId: id } };
const draft: PassDraft = { transactionId: id, kind: 'departure', shots, weightKg: '12000', manualReason: 'scale unreadable', canEnterManual: true, verified: true };

describe('gate console', () => {
  it('walks through the steps of a visit', () => {
    const ok = { verification: 'verified' as const };
    const cases: [FlowInput, string][] = [
      [{ status: null, arrival: null, departure: null }, 'start'],
      [{ status: 'open', arrival: null, departure: null }, 'arrival'],
      [{ status: 'arrival_done', arrival: ok, departure: null }, 'loading'],
      [{ status: 'arrival_done', arrival: ok, departure: null, departureRequested: true }, 'departure'],
      [{ status: 'departure_done', arrival: ok, departure: ok }, 'review'],
      [{ status: 'closed', arrival: ok, departure: ok }, 'closed'],
    ];
    for (const [input, step] of cases) expect(deriveStep(input)).toBe(step);
  });
  it('needs a reason for a failed camera', () => {
    expect(buildPass({ ...draft, shots: { ...shots, rear: {} } })).toMatchObject({ ok: false, code: 'console_camera_reason', slot: 'rear' });
    expect(buildPass({ ...draft, shots: { ...shots, rear: { missingReason: 'timeout' } } }).ok).toBe(true);
  });
  it('guards manual weight', () => {
    expect(buildPass({ ...draft, canEnterManual: false })).toMatchObject({ ok: false, code: 'console_manual_forbidden' });
    expect(buildPass({ ...draft, manualReason: '' })).toMatchObject({ ok: false, code: 'console_manual_reason' });
    expect(buildPass(draft)).toMatchObject({ ok: true, body: { weightSource: 'manual' } });
  });
  it('does not match a different plate', () => {
    const onSite = [{ id, reportNo: 'W-1', plateFront: '3AA12345', plateRear: null, openedAt: new Date() }];
    expect(matchOpenTransaction('3AA12345', onSite, 0.2).kind).toBe('exact');
    expect(matchOpenTransaction('9ZZ99999', onSite, 0.2).kind).toBe('none');
  });
});
