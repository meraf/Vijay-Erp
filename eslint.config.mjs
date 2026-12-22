import { FlatCompat } from '@eslint/eslintrc';
import react from 'eslint-plugin-react';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  {
    ignores: ['.next/**', 'node_modules/**', 'assets/**', 'src/generated/**', 'src/i18n/generated/**', 'next-env.d.ts', 'db/**', '.data/**', 'public/**'],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { react },
    rules: {
      // Every visible string comes from messages/<locale>/<namespace>.json. Only punctuation and symbols may stay in JSX.
      'react/jsx-no-literals': [
        'error',
        {
          noStrings: true,
          ignoreProps: true,
          allowedStrings: ['/', '|', '·', '•', '-', '–', '—', ':', ';', ',', '.', '(', ')', '[', ']', '%', '+', '×', '→', '←', '#', '*', '&', '…'],
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // A leading underscore marks a value that is deliberately left out (rest-sibling or unused parameter).
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    // CommonJS scripts load modules with require().
    files: ['**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // @react-pdf/renderer's <Image> is not an HTML <img>: it has no alt attribute.
    files: ['src/modules/print/pdf/**/*.tsx'],
    rules: { 'jsx-a11y/alt-text': 'off' },
  },
];

export default config;
