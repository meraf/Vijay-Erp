import { describe, expect, it } from 'vitest';
import { buildPdfUrl, canPreviewPdf, copiesHelpKey, fileNameFromDisposition, parseStoredChoice, resolveChoice, storageKey, type PrintDefaults } from './dialog-logic';
import { documentLocaleSettingSchema, printAuditBody, printQuerySchema } from './schemas';

const defaults: PrintDefaults = { copies: 2, paper: 'A4', documentLocale: 'ui' };

describe('stored choice', () => {
  it('reads a valid choice and ignores damaged fields', () => {
    expect(parseStoredChoice(JSON.stringify({ locale: 'am', copies: 1, paper: 'LETTER' }))).toEqual({ locale: 'am', copies: 1, paper: 'LETTER' });
    expect(parseStoredChoice(JSON.stringify({ locale: 'xx', copies: 3, paper: 'A3' }))).toEqual({});
    expect(parseStoredChoice('not json')).toEqual({});
    expect(parseStoredChoice(null)).toEqual({});
    expect(parseStoredChoice('42')).toEqual({});
  });
  it('keys the choice per user', () => {
    expect(storageKey('u1')).not.toBe(storageKey('u2'));
  });
});

describe('resolveChoice', () => {
  it('uses the interface language when the setting says so', () => {
    expect(resolveChoice({}, defaults, 'hi')).toEqual({ locale: 'hi', copies: 2, paper: 'A4' });
    expect(resolveChoice({}, defaults, 'fr').locale).toBe('en');
  });
  it('lets the Settings language win over the interface language', () => {
    expect(resolveChoice({}, { ...defaults, documentLocale: 'om' }, 'hi').locale).toBe('om');
  });
  it('lets the last choice win over the defaults', () => {
    expect(resolveChoice({ copies: 1, locale: 'am', paper: 'LETTER' }, defaults, 'hi')).toEqual({ locale: 'am', copies: 1, paper: 'LETTER' });
  });
});

describe('buildPdfUrl', () => {
  const choice = { locale: 'hi', copies: 2, paper: 'A4' } as const;
  it('adds the query to a plain URL', () => {
    expect(buildPdfUrl('/api/x/1/pdf', choice)).toBe('/api/x/1/pdf?locale=hi&copies=2&paper=A4&disposition=inline');
  });
  it('keeps an existing query and replaces repeated keys', () => {
    const url = buildPdfUrl('/api/x/pdf?id=5&copies=1', choice, 'attachment');
    const params = new URL(url, 'http://h').searchParams;
    expect(params.get('id')).toBe('5');
    expect(params.getAll('copies')).toEqual(['2']);
    expect(params.get('disposition')).toBe('attachment');
  });
});

describe('fileNameFromDisposition', () => {
  it('prefers the UTF-8 name, then the plain one, then the fallback', () => {
    expect(fileNameFromDisposition("attachment; filename=\"a.pdf\"; filename*=UTF-8''t%C3%A4st.pdf", 'f.pdf')).toBe('täst.pdf');
    expect(fileNameFromDisposition('inline; filename="ticket-7.pdf"', 'f.pdf')).toBe('ticket-7.pdf');
    expect(fileNameFromDisposition(null, 'f.pdf')).toBe('f.pdf');
  });
});

describe('misc', () => {
  it('previews only where the browser says it can', () => {
    expect(canPreviewPdf({ pdfViewerEnabled: true })).toBe(true);
    expect(canPreviewPdf({ pdfViewerEnabled: false })).toBe(false);
    expect(canPreviewPdf({})).toBe(false);
    expect(canPreviewPdf(undefined)).toBe(false);
  });
  it('explains one and two copies with different text', () => {
    expect(copiesHelpKey(1)).not.toBe(copiesHelpKey(2));
  });
});

describe('schemas', () => {
  it('accepts a valid audit body and defaults the mode', () => {
    expect(printAuditBody.parse({ entityType: 'weighbridge_transaction', entityId: 'abc', copies: 2, locale: 'am' }).mode).toBe('print');
  });
  it('rejects copies other than 1 or 2, unknown locales and odd entity types', () => {
    expect(printAuditBody.safeParse({ entityType: 'x', entityId: 'a', copies: 3, locale: 'en' }).success).toBe(false);
    expect(printAuditBody.safeParse({ entityType: 'x', entityId: 'a', copies: 1, locale: 'fr' }).success).toBe(false);
    expect(printAuditBody.safeParse({ entityType: "x'; --", entityId: 'a', copies: 1, locale: 'en' }).success).toBe(false);
  });
  it('turns the query string into typed values', () => {
    expect(printQuerySchema.parse({ locale: 'hi', copies: '2', paper: 'LETTER' })).toEqual({ locale: 'hi', copies: 2, paper: 'LETTER' });
    expect(printQuerySchema.parse({})).toEqual({});
    expect(printQuerySchema.safeParse({ copies: '3' }).success).toBe(false);
  });
  it('accepts "ui" or a language as the document language setting', () => {
    expect(documentLocaleSettingSchema.safeParse('ui').success).toBe(true);
    expect(documentLocaleSettingSchema.safeParse('om').success).toBe(true);
    expect(documentLocaleSettingSchema.safeParse('de').success).toBe(false);
  });
});
