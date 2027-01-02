import { fixupPluginRules } from '@eslint/compat'
import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import { requireTest } from './lint/require-test.js'

const TESTS = ['src/**/*.test.{ts,tsx}', 'src/test/**']

const ONE_EXPORT = 'Export only one thing from a .tsx file. Move types, constants and helpers to a .ts file.'

export default defineConfig([
  globalIgnores(['dist', 'dev-dist', 'coverage', 'public', '.venv', 'backend']),
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    plugins: {
      '@stylistic': stylistic,
      // eslint-plugin-react doesn't support ESLint 10 by itself yet.
      react: fixupPluginRules(react),
      'react-hooks': reactHooks,
    },
    settings: { react: { version: '18.3' } },
    rules: {
      // TypeScript already reports these.
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': 'off',

      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      'no-restricted-exports': ['error', { restrictDefaultExports: { direct: true, named: true, defaultFrom: true, namedFrom: true, namespaceFrom: true } }],

      // Line length and spacing.
      '@stylistic/max-len': ['error', { code: 150, ignoreUrls: true }],
      '@stylistic/max-statements-per-line': ['error', { max: 1 }],
      '@stylistic/no-trailing-spaces': 'error',
      '@stylistic/eol-last': 'error',
      '@stylistic/no-multiple-empty-lines': ['error', { max: 1, maxBOF: 0, maxEOF: 0 }],
      '@stylistic/indent': ['error', 2],
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: 'import', next: '*' },
        { blankLine: 'any', prev: 'import', next: 'import' },
        { blankLine: 'always', prev: '*', next: ['function', 'multiline-block-like', 'multiline-const'] },
        { blankLine: 'always', prev: ['function', 'multiline-block-like', 'multiline-const'], next: '*' },
      ],
      // Two short props may share a line with the tag. Otherwise each gets its own.
      '@stylistic/jsx-max-props-per-line': ['error', { maximum: { single: 2, multi: 1 } }],
      '@stylistic/jsx-first-prop-new-line': ['error', 'multiline-multiprop'],
      '@stylistic/jsx-closing-bracket-location': ['error', { selfClosing: 'after-props', nonEmpty: 'line-aligned' }],
      '@stylistic/jsx-closing-tag-location': ['error', 'line-aligned'],
      '@stylistic/jsx-wrap-multilines': ['error', {
        declaration: 'parens-new-line',
        assignment: 'parens-new-line',
        return: 'parens-new-line',
        arrow: 'parens-new-line',
        condition: 'parens-new-line',
        logical: 'parens-new-line',
      }],
      // Children of a multi-line element go on their own lines.
      '@stylistic/jsx-one-expression-per-line': ['error', { allow: 'single-line' }],
      // A blank line around each child that spans several lines.
      '@stylistic/jsx-newline': ['error', { prevent: true, allowMultilines: true }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: TESTS,
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
      // Each const, including every useState, counts as a statement.
      'max-statements': ['error', 20],
    },
  },
  {
    files: ['src/**/*.tsx'],
    ignores: [...TESTS, 'src/main.tsx'],
    plugins: { local: { rules: { 'require-test': requireTest } } },
    rules: {
      'local/require-test': 'error',
      'react/no-multi-comp': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: 'Program > ExportNamedDeclaration ~ ExportNamedDeclaration', message: ONE_EXPORT },
        { selector: 'ExportNamedDeclaration[specifiers.length>1]', message: ONE_EXPORT },
        { selector: 'ExportNamedDeclaration > VariableDeclaration[declarations.length>1]', message: ONE_EXPORT },
        { selector: 'ExportAllDeclaration', message: ONE_EXPORT },
      ],
    },
  },
])
