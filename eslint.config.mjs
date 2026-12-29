import js from '@eslint/js';
import globals from 'globals';
export default [
  js.configs.recommended,
  {
    files: ['js/*.mjs', 'install.js', 'sw.js'],
    languageOptions: { globals: { ...globals.browser, ...globals.serviceworker } },
    rules: { complexity: ['error', 10], eqeqeq: 'error', 'no-var': 'error', 'prefer-const': 'error' },
  },
  {
    files: ['tests/*.mjs', 'tools/*.mjs'],
    languageOptions: { globals: globals.node },
    rules: { complexity: ['error', 10] },
  },
];
