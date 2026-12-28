import { describe, expect, it } from 'vitest';
import { fillPath, isPublic, isSelfService, routeMethods, routeUrl, thousandths } from './journey-rules.mjs';

describe('journey rules', () => {
  it('reads route files', () => {
    expect(routeUrl('src/app/api/users/[id]/route.ts')).toBe('/api/users/[id]');
    expect(routeMethods('export const GET = a;\nexport const PUT = b;')).toEqual(['GET', 'PUT']);
    expect(routeMethods("export { a as GET, b as PUT } from '@/x';")).toEqual(['GET', 'PUT']);
    expect(routeMethods("export { POST } from '../read/route';")).toEqual(['POST']);
  });
  it('fills dynamic segments with harmless values', () => {
    expect(fillPath('/api/stations/[id]/cameras/[slot]')).toBe('/api/stations/00000000-0000-7000-8000-000000000000/cameras/1');
    expect(fillPath('/api/files/[...key]')).toBe('/api/files/none');
  });
  it('keeps the public and self-service lists narrow', () => {
    expect(isPublic('/api/verify/[token]')).toBe(true);
    expect(isPublic('/api/sync/blob')).toBe(true);
    expect(isPublic('/api/users')).toBe(false);
    expect(isSelfService('/api/me/password')).toBe(true);
    expect(isSelfService('/api/masterdata/items')).toBe(false);
  });
  it('compares quantities without floating point', () => {
    expect(thousandths('12.5') - thousandths('11.500')).toBe(1000n);
    expect(thousandths('-0.001')).toBe(-1n);
    expect(() => thousandths('1.2345')).toThrow();
  });
});
