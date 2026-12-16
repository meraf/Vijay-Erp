import { describe, expect, it } from 'vitest';
import { fingerprint, matchCameras } from './match';
import { backoffMs, nextLink, type Link } from './reconnect';

const cam = (deviceId: string, label = 'USB Cam (046d:0825)') => ({ deviceId, label });

describe('matchCameras', () => {
  const saved = [{ slot: 'front' as const, fingerprint: fingerprint(cam('a')) }];
  it('reconnects a known camera', () => {
    expect(matchCameras([cam('a')], saved).connected.front).toBe('a');
  });
  it('does not guess between identical cameras', () => {
    const r = matchCameras([cam('x'), cam('y')], saved);
    expect(r.lost).toEqual(['front']);
    expect(r.unknown).toHaveLength(2);
  });
});

describe('nextLink', () => {
  it('gives up after repeated failures', () => {
    let link: Link = { state: 'connected', attempt: 0 };
    for (let i = 0; i < 6; i++) link = nextLink(link, 'stream_failed');
    expect(link.state).toBe('lost');
    expect(backoffMs(20)).toBe(30_000);
  });
});
