// Collects the convention files (nav, header, settings, dashboard, reports, search, permissions) of every module
// into src/generated/*.gen.ts. Deterministic: modules sorted by folder name. See scripts/lib/registries-core.mjs.
import { fileURLToPath } from 'node:url';
import { writeAll } from './lib/registries-core.mjs';

const modulesDir = fileURLToPath(new URL('../src/modules/', import.meta.url));
const outDir = fileURLToPath(new URL('../src/generated/', import.meta.url));
const written = writeAll(modulesDir, outDir);
console.log(`registries: ${written.length} file(s) updated in ${outDir}`);
