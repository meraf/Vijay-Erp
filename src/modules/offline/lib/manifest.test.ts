import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildManifest, shortName } from './manifest';

describe('buildManifest', () => {
  it('uses the company name, falling back to the product name', () => {
    expect(buildManifest({ companyName: 'Vijay Steel', locale: 'hi' }).name).toBe('Vijay Steel');
    expect(buildManifest({ companyName: ' ', productName: 'Rebar ERP' }).name).toBe('Rebar ERP');
    expect(buildManifest().name).toBe('Vijay Rebar ERP');
  });
  it('starts in the chosen language and ignores unknown ones', () => {
    expect(buildManifest({ locale: 'am' }).start_url).toBe('/am');
    expect(buildManifest({ locale: 'zz' }).start_url).toBe('/en');
  });
  it('is installable: standalone, 192 and 512 icons and a maskable icon that exist on disk', () => {
    const m = buildManifest();
    expect(m.display).toBe('standalone');
    expect(m.icons.map((i) => `${i.sizes}/${i.purpose}`)).toEqual(['192x192/any', '512x512/any', '512x512/maskable']);
    for (const i of m.icons) expect(existsSync(`public${i.src}`)).toBe(true);
  });
  it('shortens long names at a word boundary', () => {
    expect(shortName('Vijay Rebar Manufacturing')).toBe('Vijay Rebar');
    expect(shortName('Verylongsingleword12345')).toHaveLength(12);
    expect(shortName('Vijay')).toBe('Vijay');
  });
});
