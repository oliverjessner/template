import js from '@eslint/js';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
    globalIgnores([
        '**/vendor/**',
        '**/target/**',
        '**/gen/**',
        '**/dist/**',
        '**/coverage/**',
        'test-results/**',
        'playwright-report/**',
        'src/public/assets/js/identity.js',
    ]),
    {
        files: ['**/*.{js,mjs,cjs}'],
        extends: [js.configs.recommended],
        languageOptions: { globals: globals.node },
        rules: {
            'no-empty': ['error', { allowEmptyCatch: true }],
            'no-unused-vars': ['error', { ignoreRestSiblings: true, caughtErrors: 'none' }],
        },
    },
    { files: ['src/public/**/*.js'], languageOptions: { globals: globals.browser, sourceType: 'module' } },
    { files: ['bin/*.js', 'src/server/**/*.js'], languageOptions: { sourceType: 'commonjs' } },
]);
