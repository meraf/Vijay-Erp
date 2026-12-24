import { describe, expect, it } from 'vitest';
import { deriveStatus } from './server/status';

describe('head-office status', () => {
  const ok = '2026-12-24T10:00:00.000Z';
  it('is synced only with a success and nothing waiting', () => {
    expect(deriveStatus(0, null, ok, null)).toMatchObject({ headOffice: 'synced', lastSyncedAt: ok });
    expect(deriveStatus(0, null, null, null).headOffice).toBe('pending');
  });
  it('never claims past the oldest waiting row', () => {
    expect(deriveStatus(1, '2026-12-24T09:00:00.000Z', ok, null).lastSyncedAt).toBe('2026-12-24T08:59:59.999Z');
  });
});
