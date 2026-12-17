import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { classify } from './config';
import { sealBatch, verifyBatch } from './protocol';

describe('sync protocol', () => {
  const batch = sealBatch('plant-1', '1500', [{ seq: '1', table: 'items', rowId: 'a', op: 'upsert', row: { id: 'a' } }], 'secret');
  it('accepts an intact batch and rejects tampering or a wrong token', () => {
    expect(verifyBatch(batch, 'secret')).toBe(true);
    expect(verifyBatch(batch, 'other')).toBe(false);
    expect(verifyBatch({ ...batch, rows: [] }, 'secret')).toBe(false);
  });
  it('has a classification for every migrated table', () => {
    const ddl = readdirSync('db/migrations').map((f) => readFileSync(`db/migrations/${f}`, 'utf8')).join('\n');
    const tables = [...ddl.matchAll(/^create table (?:if not exists )?(\w+)/gim)].map((m) => m[1]!);
    expect(tables.filter((t) => t !== 'schema_migrations' && !classify(t))).toEqual([]);
  });
});
