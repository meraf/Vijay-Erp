import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';
import { LOCALES, checkMessages, flatten, loadMessages, needsNoTranslation, placeholders } from './i18n-core.mjs';

const clean = () => ({
  en: { demo: { save: 'Save', count: '{n, plural, one {# row} other {# rows}}', unit: 'kg' } },
  hi: { demo: { save: 'सहेजें', count: '{n, plural, one {# पंक्ति} other {# पंक्तियाँ}}', unit: 'किग्रा' } },
  am: { demo: { save: 'አስቀምጥ', count: '{n, plural, one {# ረድፍ} other {# ረድፎች}}', unit: 'ኪ.ግ' } },
  om: { demo: { save: "Olkaa'i", count: '{n, plural, one {sarara #} other {sarara #}}', unit: 'kg' } },
});
const check = (data) => checkMessages(data, IntlMessageFormat);

describe('helpers', () => {
  it('flattens nested trees into dotted keys', () => {
    expect(flatten({ a: { b: 'x', c: { d: 'y' } }, e: 'z' })).toEqual([['a.b', 'x'], ['a.c.d', 'y'], ['e', 'z']]);
  });
  it('lists the placeholders of a message', () => {
    expect(placeholders('{b} and {a, plural, one {# x} other {# y}}')).toBe('a,b');
    expect(placeholders('no placeholders')).toBe('');
  });
  it('recognises text that needs no translation', () => {
    for (const text of ['kg', '%', 'PDF', '{n} kg', 'QR / OCR', '12.5']) expect(needsNoTranslation(text), text).toBe(true);
    for (const text of ['Save', 'Delete {name}', 'Weight in kg']) expect(needsNoTranslation(text), text).toBe(false);
  });
});

describe('checkMessages', () => {
  it('accepts a clean set', () => {
    expect(check(clean())).toEqual([]);
  });
  it('reports missing and extra keys', () => {
    const data = clean();
    delete data.hi.demo.unit;
    data.am.demo.extra = 'ተጨማሪ';
    const problems = check(data).join('\n');
    expect(problems).toContain('hi: missing key demo.unit');
    expect(problems).toContain('am: key demo.extra does not exist in en');
  });
  it('reports empty values', () => {
    const data = clean();
    data.om.demo.save = '  ';
    expect(check(data).join('\n')).toContain('om: demo.save is empty');
  });
  it('reports invalid ICU', () => {
    const data = clean();
    data.en.demo.count = '{n, plural, one {# row}';
    expect(check(data).join('\n')).toContain('en: demo.count is not valid ICU');
  });
  it('reports placeholder differences', () => {
    const data = clean();
    data.hi.demo.count = '{m, plural, one {# पंक्ति} other {# पंक्तियाँ}}';
    expect(check(data).join('\n')).toContain('hi: demo.count has placeholders [m] but en has [n]');
  });
  it('reports hi and am text without their script', () => {
    const data = clean();
    data.hi.demo.save = 'Save';
    data.am.demo.save = 'Save';
    const problems = check(data).join('\n');
    expect(problems).toContain('hi: demo.save has no Devanagari characters');
    expect(problems).toContain('am: demo.save has no Ethiopic characters');
  });
  it('reports om text identical to en, but allows units and codes', () => {
    const data = clean();
    data.om.demo.save = 'Save';
    expect(check(data).join('\n')).toContain('om: demo.save is identical to en');
    expect(check(clean())).toEqual([]); // 'kg' is the same in om and en
  });
  it('allows language names to be written in their own language everywhere', () => {
    const data = clean();
    for (const locale of LOCALES) data[locale].lang = { names: { en: 'English' } };
    expect(check(data)).toEqual([]);
  });
});

describe('the real messages', () => {
  const data = loadMessages(new URL('../../messages/', import.meta.url));
  it('pass every check in all four languages', () => {
    expect(check(data)).toEqual([]);
  });
  it('define the foundation namespaces in every language', () => {
    for (const locale of LOCALES) for (const ns of ['common', 'nav', 'errors', 'shell', 'lang']) expect(data[locale][ns], `${locale}/${ns}`).toBeTruthy();
  });
  it('have at least 150 common strings and every generic error code', () => {
    expect(flatten(data.en.common).length).toBeGreaterThanOrEqual(150);
    const codes = ['unauthorized', 'forbidden', 'not_found', 'validation_failed', 'conflict', 'mutation_in_progress', 'rate_limited', 'server_error', 'network_error'];
    for (const locale of LOCALES) for (const code of codes) expect(typeof data[locale].errors[code], `${locale} errors.${code}`).toBe('string');
  });
  it('name every navigation group and every language', () => {
    for (const locale of LOCALES) {
      for (const group of ['operations', 'production', 'quality', 'people', 'reports', 'administration']) expect(data[locale].nav.groups[group]).toBeTruthy();
      for (const code of LOCALES) expect(data[locale].lang.names[code]).toBeTruthy();
    }
  });
});
