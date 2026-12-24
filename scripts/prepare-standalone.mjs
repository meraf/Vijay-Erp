// Copies what Next leaves out of the standalone folder. Run after `BUILD_TARGET=server npm run build`.
import { cpSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function prepareStandalone(root) {
  const out = join(root, '.next', 'standalone');
  if (!existsSync(join(out, 'server.js'))) throw new Error('No standalone build: run BUILD_TARGET=server npm run build');
  for (const dir of ['public', join('.next', 'static'), 'assets']) cpSync(join(root, dir), join(out, dir), { recursive: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) prepareStandalone(process.cwd());
