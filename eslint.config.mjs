import { FlatCompat } from '@eslint/eslintrc';
import react from 'eslint-plugin-react';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

export default [
  {
    ignores: ['.next/**', 'node_modules/**', 'assets/**', 'src/generated/**', 'src/i18n/generated/**', 'next-env.d.ts', 'db/**', '.data/**'],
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
];
