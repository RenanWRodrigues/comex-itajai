import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Use the structured, redacting logger (src/lib/log.ts, prompt 06) instead of console.log.
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Command-line scripts (db:migrate, seed:sim, db:prune) report their result to whoever ran them.
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'build/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'e2e/__screenshots__/**',
      'design-reference/**',
      '.claude/**',
      'next-env.d.ts',
    ],
  },
];

export default eslintConfig;
