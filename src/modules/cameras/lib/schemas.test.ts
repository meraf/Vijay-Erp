import { describe, expect, it } from 'vitest';
import { assignmentSchema, roiSchema } from './schemas';

describe('camera schemas', () => {
  it('keeps the region inside the frame', () => {
    expect(roiSchema.safeParse({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }).success).toBe(true);
    expect(roiSchema.safeParse({ x: 0.8, y: 0, w: 0.5, h: 0.5 }).success).toBe(false);
  });
  it('needs a safe URL for network cameras', () => {
    const base = { sourceType: 'url', fingerprint: 'f', displayName: 'Gate' };
    expect(assignmentSchema.safeParse(base).success).toBe(false);
    expect(assignmentSchema.safeParse({ ...base, url: 'http://u:p@10.0.0.2/s.jpg' }).success).toBe(false);
    expect(assignmentSchema.safeParse({ ...base, url: 'http://10.0.0.2/s.jpg' }).success).toBe(true);
  });
});
