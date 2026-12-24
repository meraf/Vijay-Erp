import { describe, expect, it } from 'vitest';
import { cleanUrl, compareMaps, migrationProblems, parseOptions, reportMarkdown } from './migrate-vercel-core.mjs';

const env = { SOURCE_DATABASE_URL: 'postgres://u:p@cloud.example/db', TARGET_DATABASE_URL: 'postgres://u:p@localhost/db', TO_STORAGE_LOCAL_DIR: '/s' };
const m = (name, checksum = 'a') => ({ name, checksum });

describe('parseOptions', () => {
  it('accepts a full run and a maintenance switch', () => {
    expect(parseOptions(['--from-storage', 'vercel-blob', '--check'], env)).toMatchObject({ check: true, fromStorage: 'vercel-blob', drainSeconds: 65 });
    expect(parseOptions(['--maintenance', 'off'], { SOURCE_DATABASE_URL: env.SOURCE_DATABASE_URL }).maintenance).toBe('off');
  });
  it('refuses unsafe or incomplete input', () => {
    expect(() => parseOptions([], env)).toThrow('--from-storage');
    expect(() => parseOptions(['--from-storage', 's3'], { ...env, TARGET_DATABASE_URL: 'postgres://x:y@cloud.example:5432/db' })).toThrow('same database');
    expect(() => parseOptions(['--maintenance', 'maybe'], env)).toThrow('on or off');
    expect(() => parseOptions(['--from-storage'], env)).toThrow('needs a value');
    expect(() => parseOptions(['--force'], env)).toThrow('Unknown option');
  });
  it('drops the libpq-only parameter', () => {
    expect(cleanUrl('postgres://u:p@h/db?sslmode=require&channel_binding=require')).toBe('postgres://u:p@h/db?sslmode=require');
  });
});

describe('verification', () => {
  it('reports missing, altered and unexpected migrations', () => {
    expect(migrationProblems([m('1'), m('2')], [m('1'), m('2')], [m('1'), m('2')])).toEqual([]);
    expect(migrationProblems([m('1'), m('2')], [m('1', 'b'), m('3')])).toHaveLength(3);
    expect(migrationProblems([m('1')], [m('1')], [])).toEqual(['plant database against hosted database: 1 is missing']);
  });
  it('compares counts and writes rollback steps only for a passed run', () => {
    const counts = compareMaps({ a: '1', b: '2' }, { a: '1' });
    expect(counts.map((c) => c.ok)).toEqual([true, false]);
    const report = { startedAt: 't', ok: false, problems: ['x'], counts, sequences: [], files: { checked: 0, bad: 0 } };
    expect(reportMarkdown(report)).toContain('DIFFERENT');
    expect(reportMarkdown(report)).not.toContain('Rollback');
    expect(reportMarkdown({ ...report, ok: true, problems: [] })).toContain('Rollback');
  });
});
