import { describe, expect, it } from 'vitest';
import { deploymentWarnings, migrationPlan } from './vercel-build-core.mjs';

describe('migrationPlan', () => {
  it('keeps the old default, skips previews, and is strict when asked', () => {
    expect(migrationPlan({})).toMatchObject({ run: true, strict: false });
    expect(migrationPlan({ VERCEL_ENV: 'preview' }).run).toBe(false);
    expect(migrationPlan({ VERCEL_ENV: 'preview', RUN_MIGRATIONS_ON_BUILD: 'true' })).toMatchObject({ run: true, strict: true });
    expect(migrationPlan({ RUN_MIGRATIONS_ON_BUILD: 'false' }).run).toBe(false);
    expect(migrationPlan({ SKIP_DB_PREPARE: '1', RUN_MIGRATIONS_ON_BUILD: 'true' }).run).toBe(false);
  });
  it('rejects a mistyped flag', () => {
    expect(() => migrationPlan({ RUN_MIGRATIONS_ON_BUILD: 'ture' })).toThrow();
  });
});

describe('deploymentWarnings', () => {
  const good = { DATABASE_URL: 'postgres://h/db', APP_SECRET: 'x'.repeat(32), BLOB_READ_WRITE_TOKEN: 't', PUBLIC_BASE_URL: 'https://erp.example.com' };
  it('is quiet for a complete setup', () => expect(deploymentWarnings(good)).toEqual([]));
  it('flags a local disk and a LAN OCR worker', () => {
    expect(deploymentWarnings({ ...good, BLOB_READ_WRITE_TOKEN: '', OCR_DRIVER: 'worker' })).toHaveLength(2);
  });
});
