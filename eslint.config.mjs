import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
export default [
 {ignores:['dist/**','node_modules/**','playwright-report/**','test-results/**','.ops-data/**']},
 {...js.configs.recommended,files:['**/*.mjs'],languageOptions:{globals:{...globals.node,...globals.browser}}},
 ...ts.configs.recommended,
];
