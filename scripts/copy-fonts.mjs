// Copies the Noto fonts used by the PDF engine into assets/fonts (generated, never committed).
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const target = new URL('assets/fonts/', root);
mkdirSync(target, { recursive: true });

const families = [
  ['noto-sans', 'NotoSans'],
  ['noto-sans-devanagari', 'NotoSansDevanagari'],
  ['noto-sans-ethiopic', 'NotoSansEthiopic'],
];
const weights = [['400Regular', 'Regular'], ['700Bold', 'Bold']];
for (const [pkg, family] of families) {
  for (const [folder, weight] of weights) {
    const source = new URL(`node_modules/@expo-google-fonts/${pkg}/${folder}/${family}_${folder}.ttf`, root);
    copyFileSync(source, new URL(`${family}-${weight}.ttf`, target));
  }
}
console.log(`fonts copied to ${fileURLToPath(target)}`);
