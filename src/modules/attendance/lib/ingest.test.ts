import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deviceHealth, deviceInput } from './devices';
import { ingestBody, newDeviceToken, punchDirection, timestampFresh, tokenHash, verifySignature } from './ingest';

/** The gateway's signature (services/device-gateway/README.md). Not imported: that would pull the gateway into the app's type check. */
const sign = (key: string, timestamp: string, serial: string, body: string) => createHmac('sha256', key).update(`${timestamp}\n${serial}\n${body}`).digest('hex');
const token = newDeviceToken();
const rawBody = JSON.stringify({ serial: 'SIM1', batchId: 'b1', punches: [{ pin: '7', at: '2026-03-10 08:00:00', status: 0, verify: 1, workCode: null }] });
const signed = { serial: 'SIM1', token, timestamp: '1000', rawBody, signature: sign(token, '1000', 'SIM1', rawBody) };

describe('ingest signature', () => {
  it('accepts what the gateway signs', () => expect(verifySignature(signed, tokenHash(token))).toBe(true));
  it('refuses a changed body, serial, time, token or unknown device', () => {
    const hash = tokenHash(token);
    expect(verifySignature({ ...signed, rawBody: `${rawBody} ` }, hash)).toBe(false);
    expect(verifySignature({ ...signed, serial: 'SIM2' }, hash)).toBe(false);
    expect(verifySignature({ ...signed, timestamp: '1001' }, hash)).toBe(false);
    expect(verifySignature(signed, tokenHash(newDeviceToken()))).toBe(false);
    expect(verifySignature(signed, null)).toBe(false);
    const other = newDeviceToken();
    const forged = createHmac('sha256', other).update(`1000\nSIM1\n${rawBody}`).digest('hex');
    expect(verifySignature({ ...signed, token: other, signature: forged }, hash)).toBe(false);
  });
  it('limits clock skew', () => {
    expect(timestampFresh('1000', new Date(1_300_000))).toBe(true);
    expect(timestampFresh('1000', new Date(1_301_000))).toBe(false);
    expect(timestampFresh('abc', new Date(0))).toBe(false);
  });
});

describe('punch and device rules', () => {
  it('parses a gateway batch and refuses a bad time', () => {
    expect(ingestBody.safeParse(JSON.parse(rawBody)).success).toBe(true);
    expect(ingestBody.safeParse({ serial: 'SIM1', batchId: 'b', punches: [{ pin: '7', at: '2026-13-01 08:00:00' }] }).success).toBe(false);
  });
  it('uses status keys only when switched on', () => {
    expect(punchDirection(1, false)).toBe('auto');
    expect([0, 1, 2, 3, 4, 5, 9, null].map((s) => punchDirection(s, true))).toEqual(['in', 'out', 'out', 'in', 'in', 'out', 'auto', 'auto']);
  });
  it('reserves the file import serial', () => {
    expect(deviceInput.safeParse({ serial: 'csv-import', name: 'x' }).success).toBe(false);
    expect(deviceInput.safeParse({ serial: 'AB12', name: 'Gate' }).success).toBe(true);
  });
  it('reports health', () => {
    const now = Date.parse('2026-03-10T08:10:00Z');
    expect(deviceHealth(false, null, now)).toBe('inactive');
    expect(deviceHealth(true, null, now)).toBe('unknown');
    expect(deviceHealth(true, undefined, now)).toBe('missing');
    expect(deviceHealth(true, { lastSeenAt: null }, now)).toBe('never');
    expect(deviceHealth(true, { lastSeenAt: '2026-03-10T08:06:00Z' }, now)).toBe('online');
    expect(deviceHealth(true, { lastSeenAt: '2026-03-10T08:00:00Z' }, now)).toBe('offline');
  });
});
