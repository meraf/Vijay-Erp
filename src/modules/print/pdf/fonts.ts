import { existsSync } from 'node:fs';
import path from 'node:path';
import { Font } from '@react-pdf/renderer';

export const FAMILY = { latin: 'NotoSans', devanagari: 'NotoSansDevanagari', ethiopic: 'NotoSansEthiopic' } as const;
const WEIGHTS = [['Regular', 400], ['Bold', 700]] as const;

interface Glyph { codePoints: number[]; constructor: new (id: number, codePoints: number[], font: unknown) => Glyph }
interface ShapingFont { getGlyph(id: number, codePoints?: number[]): Glyph }

/**
 * fontkit caches glyphs. A glyph that stands for no character (added while shaping) comes back
 * carrying the characters of an earlier use, so react-pdf miscounts and drops the end of the
 * line: "तालिका" prints as "तालि". Such requests get their own copy with no characters.
 */
function isolateUnmappedGlyphs(font: ShapingFont) {
  const original = font.getGlyph;
  const unmapped = new Map<number, Glyph>();
  font.getGlyph = function (this: ShapingFont, id, codePoints = []) {
    const glyph = original.call(this, id, codePoints);
    if (codePoints.length || !glyph?.codePoints.length) return glyph;
    let copy = unmapped.get(id);
    if (!copy) unmapped.set(id, (copy = new glyph.constructor(id, [], this)));
    return copy;
  };
}

let registered = false;
let ready: Promise<void> | null = null;

function register(directory: string) {
  for (const family of Object.values(FAMILY)) {
    const fonts = WEIGHTS.map(([name, fontWeight]) => {
      const src = path.join(directory, `${family}-${name}.ttf`);
      if (!existsSync(src)) throw new Error(`font_missing: ${src} (run "npm run fonts")`);
      return { src, fontWeight };
    });
    Font.register({ family, fonts });
  }
  // No hyphenation. Very long Latin tokens (hashes, codes) break anywhere; the empty
  // strings make react-pdf break there without drawing a hyphen.
  Font.registerHyphenationCallback((word) =>
    word.length > 24 && /^[\x21-\x7e]+$/.test(word) ? Array.from(word).flatMap((c) => [c, '']) : [word]);
  registered = true;
}

async function load() {
  for (const fontFamily of Object.values(FAMILY)) {
    for (const [, fontWeight] of WEIGHTS) {
      const source = Font.getFont({ fontFamily, fontWeight });
      await source.load();
      isolateUnmappedGlyphs(source.data as unknown as ShapingFont);
    }
  }
}

/** Registers and loads the fonts once per process. */
export function registerFonts(directory = path.join(process.cwd(), 'assets', 'fonts')) {
  return (ready ??= (async () => {
    if (!registered) register(directory);
    await load();
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  }));
}
