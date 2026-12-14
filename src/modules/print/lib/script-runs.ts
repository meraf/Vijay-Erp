export type Script = 'latin' | 'devanagari' | 'ethiopic';
export interface Run { script: Script; text: string }

const within = (cp: number, from: number, to: number) => cp >= from && cp <= to;
const isDevanagari = (cp: number) => within(cp, 0x0900, 0x097f) || within(cp, 0xa8e0, 0xa8ff) || within(cp, 0x1cd0, 0x1cff);
const isEthiopic = (cp: number) => within(cp, 0x1200, 0x139f) || within(cp, 0x2d80, 0x2ddf) || within(cp, 0xab00, 0xab2f) || within(cp, 0x1e7e0, 0x1e7ff);
/** Spaces and (non-)joiners stay with their neighbours, so conjunct shaping is never cut. */
const isNeutral = (char: string) => /[\s\u200c\u200d]/.test(char);

/** Splits text into runs that one font can draw. Digits and punctuation go to the Latin font. */
export function splitRuns(text: string): Run[] {
  const runs: Run[] = [];
  let leading = '';
  for (const char of text) {
    const last = runs.at(-1);
    if (isNeutral(char)) {
      if (last) last.text += char;
      else leading += char;
      continue;
    }
    const cp = char.codePointAt(0)!;
    const script: Script = isDevanagari(cp) ? 'devanagari' : isEthiopic(cp) ? 'ethiopic' : 'latin';
    if (last?.script === script) last.text += char;
    else runs.push({ script, text: leading + char });
    leading = '';
  }
  if (!runs.length && leading) runs.push({ script: 'latin', text: leading });
  return runs;
}
