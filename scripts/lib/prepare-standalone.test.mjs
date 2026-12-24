import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { prepareStandalone } from '../prepare-standalone.mjs';

it('refuses a missing build, then copies static files, public and fonts', () => {
  const root = mkdtempSync(join(tmpdir(), 'standalone-'));
  const put = (path) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), 'x');
  };
  try {
    expect(() => prepareStandalone(root)).toThrow('No standalone build');
    ['.next/standalone/server.js', '.next/static/a.js', 'public/sw.js', 'assets/fonts/f.ttf'].forEach(put);
    prepareStandalone(root);
    for (const path of ['.next/static/a.js', 'public/sw.js', 'assets/fonts/f.ttf'])
      expect(existsSync(join(root, '.next/standalone', path))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
