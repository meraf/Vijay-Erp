import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Logic tests run in node. Component tests (*.test.tsx under src/components) opt into jsdom with
// a `// @vitest-environment jsdom` first line; src/test/setup.ts adds jest-dom matchers and DOM polyfills.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { setupFiles: ['./src/test/setup.ts'] },
});
