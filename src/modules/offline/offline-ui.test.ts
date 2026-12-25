import { readFileSync } from 'node:fs';
import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';
import type { BlobSummary, OutboxItem } from './client/types';
import { deriveSaveState } from './lib/save-state';
import {
  buildRows, canDiscard, canEdit, canRetry, chipCount, chipLevel, errorKey, exportFileName, needsSignIn, parseBody, percent, saveStateTone,
} from './lib/status-view';

const base = { seq: 1, mutationId: 'm', ownerId: 'u1', entity: null, attempts: 0, nextAttemptAt: 0, error: null, createdAt: 100 };
const record = (over: Partial<OutboxItem> & { id: string }): OutboxItem => ({
  ...base, route: '/api/x', label: 'Receipt', method: 'POST', body: { a: 1 }, orderKey: null, blobIds: [], status: 'pending', ...over,
});
const blob = (over: Partial<BlobSummary> & { id: string }): BlobSummary => ({
  ...base, route: '/api/files', label: 'Photo', status: 'pending', parentId: 'r1', mime: 'image/jpeg', size: 1000, sha256: 'h', fileName: 'a.jpg', fields: {}, ...over,
});

describe('chipLevel', () => {
  const none = { pending: 0, failed: 0, held: 0 };
  it('shows a failed item before anything else', () => expect(chipLevel('offline', { ...none, failed: 1 })).toBe('failed'));
  it('shows the connection before waiting items', () => {
    expect(chipLevel('offline', { ...none, pending: 2 })).toBe('offline');
    expect(chipLevel('server_unreachable', { ...none, pending: 2 })).toBe('unreachable');
  });
  it('counts held files as waiting', () => expect(chipLevel('online', { ...none, held: 1 })).toBe('pending'));
  it('is ok when connected and empty, or before the queue is read', () => {
    expect(chipLevel('online', none)).toBe('ok');
    expect(chipLevel('online', null)).toBe('ok');
  });
  it('counts unsent items for the badge', () => {
    expect(chipCount({ unsent: 4 })).toBe(4);
    expect(chipCount(null)).toBe(0);
  });
});

describe('save state', () => {
  it('maps every state to a tone', () => {
    expect(Object.keys(saveStateTone).sort()).toEqual(['attention', 'device', 'head_office', 'server']);
  });
  it('never claims head office without proof', () => {
    expect(deriveSaveState('none', 1000, null)).toBe('server');
    expect(deriveSaveState('none', 1000, { headOffice: 'synced', lastSyncedAt: new Date(2000).toISOString(), pending: 0 })).toBe('head_office');
    expect(deriveSaveState('none', 3000, { headOffice: 'synced', lastSyncedAt: new Date(2000).toISOString(), pending: 0 })).toBe('server');
    expect(deriveSaveState('failed', 1000, null)).toBe('attention');
    expect(deriveSaveState('unsent', null, null)).toBe('device');
  });
});

describe('buildRows', () => {
  const view = {
    records: [record({ id: 'r1', createdAt: 300 }), record({ id: 'r2', status: 'failed', createdAt: 400, error: { code: 'conflict' } })],
    blobs: [blob({ id: 'b1', createdAt: 200, status: 'held' })],
  };
  it('lists problems first, then by age, and merges files', () => {
    expect(buildRows(view, 'u1').map((row) => row.id)).toEqual(['r2', 'r1', 'b1']);
  });
  it('marks other users items and blocks their actions', () => {
    const rows = buildRows({ records: [record({ id: 'r9', ownerId: 'u2', status: 'failed' })], blobs: [] }, 'u1');
    expect(rows[0]!.foreign).toBe(true);
    expect(canRetry(rows[0]!) || canEdit(rows[0]!) || canDiscard(rows[0]!)).toBe(false);
  });
  it('treats items without an owner as the current user\'s', () => {
    expect(buildRows({ records: [record({ id: 'r8', ownerId: null })], blobs: [] }, 'u1')[0]!.foreign).toBe(false);
  });
  it('allows edit only for failed records, never while sending', () => {
    const [failed, , file] = buildRows(view, 'u1');
    expect(canEdit(failed!)).toBe(true);
    expect(canEdit(file!)).toBe(false);
    const sending = buildRows({ records: [record({ id: 's', status: 'sending' })], blobs: [] }, 'u1')[0]!;
    expect(canDiscard(sending)).toBe(false);
    expect(canRetry(sending)).toBe(false);
  });
  it('does not allow retry on a held file', () => {
    expect(canRetry(buildRows({ records: [], blobs: [blob({ id: 'h', status: 'held' })] }, 'u1')[0]!)).toBe(false);
  });
});

describe('errors and sign-in', () => {
  it('uses the generic text for unknown server codes', () => {
    const known = (key: string) => key === 'conflict';
    expect(errorKey('conflict', known)).toBe('conflict');
    expect(errorKey('insufficient_stock', known)).toBe('rejected');
    expect(errorKey(null, known)).toBeNull();
  });
  it('asks for sign-in when paused or when an item needs a session', () => {
    const rows = buildRows({ records: [record({ id: 'a', error: { code: 'auth_required' } })], blobs: [] }, 'u1');
    expect(needsSignIn({ paused: true }, [])).toBe(true);
    expect(needsSignIn({ paused: false }, rows)).toBe(true);
    expect(needsSignIn({ paused: false }, [])).toBe(false);
    expect(needsSignIn(null, [])).toBe(false);
  });
});

describe('helpers', () => {
  it('parses edited JSON and rejects broken text', () => {
    expect(parseBody('{"qty":"5.000"}')).toEqual({ ok: true, value: { qty: '5.000' } });
    expect(parseBody('{"qty":')).toEqual({ ok: false });
  });
  it('builds a safe export file name', () => {
    expect(exportFileName(new Date('2026-12-20T08:30:15.123Z'))).toBe('outbox-failed-2026-12-20T08-30-15-123Z.json');
  });
  it('clamps progress to whole percent', () => {
    expect(percent(0.456)).toBe(46);
    expect(percent(2)).toBe(100);
    expect(percent(undefined)).toBe(0);
  });
});

type Tree = { [key: string]: string | Tree };
const load = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${ns}.json`, import.meta.url), 'utf8')) as Tree;
const flatten = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`)));
const script: Record<string, RegExp> = { hi: /\p{Script=Devanagari}/u, am: /\p{Script=Ethiopic}/u };

describe.each(['pwa', 'offline', 'sync'])('%s messages (step 17)', (namespace) => {
  const english = new Map(flatten(load('en', namespace)));
  it.each(['hi', 'am', 'om'])('%s has the same keys, is translated and parses', (locale) => {
    const entries = flatten(load(locale, namespace));
    expect(entries.map(([key]) => key)).toEqual([...english.keys()]);
    for (const [key, text] of entries) {
      expect(text.trim(), key).not.toBe('');
      expect(text, key).not.toBe(english.get(key));
      if (script[locale]) expect(text, key).toMatch(script[locale]!);
      expect(String(new IntlMessageFormat(text, locale === 'om' ? 'en' : locale).format({ ...Object.fromEntries([...text.matchAll(/\{(\w+)/g)].map((m) => [m[1]!, 'x'])), ...{ count: 2, time: 'T', used: 'U', total: 'V', percent: 5 } })), key).not.toMatch(/[{}]/);
    }
  });
  it('has the keys the screens use', () => {
    const keys = new Set(english.keys());
    const needed: Record<string, string[]> = {
      offline: ['chip.label', 'chip.checkNow', 'chip.openOutbox', 'saveState.device', 'saveState.server', 'saveState.head_office', 'saveState.attention', 'errors.rejected', 'connection.online'],
      sync: ['title', 'cacheCleared', 'storageUnknown', 'details.route', 'details.payload', 'actions.showDetails', 'actions.hideDetails', 'edit.title', 'edit.body', 'edit.invalid', 'edit.save', 'paused', 'empty'],
      pwa: ['install.title', 'install.button', 'update.reload', 'offlinePage.title'],
    };
    for (const key of needed[namespace]!) expect(keys.has(key), key).toBe(true);
  });
});
