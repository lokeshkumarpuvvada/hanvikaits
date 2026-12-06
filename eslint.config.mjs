import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';

const sourceFiles = ['**/*.js', '**/*.mjs', '**/*.jsx'];

export default [
    {
        ignores: [
            '**/node_modules/**',
            '**/.next/**',
            '**/coverage/**',
            '**/out/**',
        ],
    },
    // These input validators intentionally match control characters.
    {
        ...js.configs.recommended,
        files: sourceFiles,
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parserOptions: {
                ecmaFeatures: { jsx: true },
            },
            globals: {
                ...globals.node,
                ...globals.browser,
            },
        },
        plugins: {
            react,
        },
        rules: {
            ...js.configs.recommended.rules,
            'no-unused-vars': ['error', {
                args: 'after-used',
                argsIgnorePattern: '^_',
                caughtErrors: 'none',
                ignoreRestSiblings: true,
                varsIgnorePattern: '^_',
            }],
            'react/jsx-uses-vars': 'error',
        },
    },
    {
        files: ['src/admin/page-files.js', 'src/admin/pages.js'],
        rules: {
            'no-control-regex': 'off',
        },
    },
];
