// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import storybook from 'eslint-plugin-storybook';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/storybook-static/**',
      // Service Worker gerado pelo MSW (`msw init`) para as stories.
      '**/.storybook/public/**',
      '**/*.config.js',
      // gerador dos PDFs de direção visual (scripts de design, fora do build)
      'docs/design/opcoes/tools/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['apps/api/**', 'packages/mcp/**', 'packages/shared/**', 'packages/tokens/**'],
    languageOptions: { globals: globals.node },
  },
  // JS puro de deploy (entrada da Vercel Function e checagens de build): fora dos tsconfigs.
  {
    files: ['api/**/*.mjs', 'scripts/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['api/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // TanStack Router: `throw redirect(...)` / `throw notFound()` é o padrão da biblioteca.
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            { from: 'package', package: '@tanstack/router-core', name: 'Redirect' },
            { from: 'package', package: '@tanstack/router-core', name: 'NotFoundError' },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.tsx'],
    ...jsxA11y.flatConfigs.strict,
  },
  // Storybook: regras de CSF para *.stories.* e checagem de addons do main.ts.
  ...storybook.configs['flat/recommended'],
  {
    files: ['apps/web/.storybook/main.ts'],
    rules: {
      'storybook/no-uninstalled-addons': [
        'error',
        { packageJsonLocation: './apps/web/package.json' },
      ],
    },
  },
  {
    // O preset do Storybook desliga rules-of-hooks nas stories; mantemos ligado (sem afrouxar src).
    files: ['apps/web/**/*.stories.tsx'],
    rules: { 'react-hooks/rules-of-hooks': 'error' },
  },
  prettier,
);
