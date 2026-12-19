import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPrintOptions } from './lib/print-options';
import { DEFAULT_COMPANY, MAX_IMAGE_BYTES, auditView, cleanCompany, companySchema, decodeImage, readCompany, sameCompany, toCompanyProfile, type CompanyData } from './lib/company';

// 1x1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const base: CompanyData = { ...DEFAULT_COMPANY, legalName: { en: 'Vijay Steel Pvt Ltd', hi: 'विजय स्टील' }, taxIds: [{ label: 'TIN', value: '0012345' }] };

describe('company schema', () => {
  it('needs an English legal name', () => {
    expect(companySchema.safeParse({ ...base, legalName: { hi: 'x' } }).success).toBe(false);
    expect(companySchema.safeParse(base).success).toBe(true);
  });
  it('checks email, website and image size', () => {
    expect(companySchema.safeParse({ ...base, email: 'nope' }).success).toBe(false);
    expect(companySchema.safeParse({ ...base, email: 'a@b.com', website: 'https://x.com' }).success).toBe(true);
    expect(companySchema.safeParse({ ...base, website: 'x.com' }).success).toBe(false);
    expect(companySchema.safeParse({ ...base, logoLight: { mime: 'image/png', data: 'A'.repeat(600_000) } }).success).toBe(false);
    expect(companySchema.safeParse({ ...base, logoLight: { mime: 'image/gif', data: PNG } }).success).toBe(false);
  });
  it('cleans blanks before validation', () => {
    const cleaned = cleanCompany({ ...base, phones: [' 0911 ', ''], taxIds: [{ label: 'VAT', value: '' }, { label: ' TIN ', value: ' 1 ' }], tradeName: { en: '  ', hi: 'क' } });
    expect(cleaned.phones).toEqual(['0911']);
    expect(cleaned.taxIds).toEqual([{ label: 'TIN', value: '1' }]);
    expect(cleaned.tradeName).toEqual({ hi: 'क' });
  });
});

describe('readCompany', () => {
  it('returns defaults for nothing and keeps valid fields of a damaged value', () => {
    expect(readCompany(undefined)).toEqual(DEFAULT_COMPANY);
    const part = readCompany({ legalName: { en: 'A' }, email: 'broken', phones: ['123'] });
    expect(part.legalName).toEqual({ en: 'A' });
    expect(part.email).toBe('');
    expect(part.phones).toEqual(['123']);
  });
});

describe('toCompanyProfile', () => {
  it('is undefined without a legal name', () => expect(toCompanyProfile(DEFAULT_COMPANY)).toBeUndefined());
  it('maps names, tax IDs and the print logo', () => {
    const profile = toCompanyProfile({ ...base, logoPrint: { mime: 'image/png', data: PNG } })!;
    expect(profile.legalName).toEqual({ en: 'Vijay Steel Pvt Ltd', hi: 'विजय स्टील' });
    expect(profile.taxIds).toEqual([{ label: 'TIN', value: '0012345' }]);
    expect(profile.logo?.format).toBe('png');
    expect(profile.logo?.data.length).toBeGreaterThan(0);
    expect(profile.tradeName).toBeUndefined();
  });
  it('prefers the print logo, falls back to the light one and honours showLogo', () => {
    const light = { mime: 'image/png' as const, data: PNG };
    expect(toCompanyProfile({ ...base, logoLight: light })!.logo).toBeDefined();
    expect(toCompanyProfile({ ...base, logoLight: light }, { showLogo: false })!.logo).toBeUndefined();
  });
  it('keeps only English and the asked language', () => {
    expect(toCompanyProfile(base, { locale: 'am' })!.legalName).toEqual({ en: 'Vijay Steel Pvt Ltd' });
    expect(toCompanyProfile(base, { locale: 'hi' })!.legalName.hi).toBe('विजय स्टील');
  });
  it('drops an image whose bytes do not match its type', () => {
    expect(decodeImage({ mime: 'image/jpeg', data: PNG })).toBeUndefined();
    expect(decodeImage(null)).toBeUndefined();
    expect(MAX_IMAGE_BYTES).toBe(400_000);
  });
});

describe('audit and compare', () => {
  it('audit copies hide image bytes', () => {
    const view = auditView({ ...base, stamp: { mime: 'image/png', data: PNG } }) as { stamp: { bytes: number } };
    expect(view.stamp.bytes).toBeGreaterThan(0);
    expect(JSON.stringify(view)).not.toContain(PNG);
  });
  it('compares by value', () => expect(sameCompany(base, { ...base })).toBe(true));
});

describe('buildPrintOptions', () => {
  it('maps settings to engine options', () => {
    const o = buildPrintOptions('hi', { 'print.paper': 'Letter', 'print.margin_mm': 15, 'print.default_copies': 2, 'localization.time_zone': 'Africa/Addis_Ababa', 'print.copy_label_first': { en: 'A' }, 'print.copy_label_second': { en: 'B' } }, undefined);
    expect(o).toMatchObject({ locale: 'hi', paper: 'LETTER', copies: 2, margins: { top: 15, right: 15, bottom: 15, left: 15 }, timeZone: 'Africa/Addis_Ababa', copyLabels: [{ en: 'A' }, { en: 'B' }] });
    expect(o.company).toBeUndefined();
  });
  it('uses safe defaults and lets overrides win but never the locale', () => {
    const o = buildPrintOptions('en', {}, undefined, { copies: 1, documentNumber: 'WB-1', locale: 'om' });
    expect(o).toMatchObject({ paper: 'A4', copies: 1, documentNumber: 'WB-1', locale: 'en' });
  });
});

describe('messages', () => {
  const flat = (o: unknown, p = ''): string[] => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => flat(v, p ? `${p}.${k}` : k)) : [p]);
  it('has identical keys in all four languages', () => {
    const keys = ['en', 'hi', 'am', 'om'].map((l) => flat(JSON.parse(readFileSync(`messages/${l}/company.json`, 'utf8'))).sort());
    for (const k of keys) expect(k).toEqual(keys[0]);
  });
});
