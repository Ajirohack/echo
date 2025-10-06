module.exports = {
  root: true,
  env: {
    browser: true,
    es2021: true,
    node: true,
    jest: true
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'prettier'
  ],
  overrides: [
    {
      env: {
        node: true
      },
      files: [
        '.eslintrc.{js,cjs}',
        'vite.config.ts',
        'electron-builder.js'
      ],
      parserOptions: {
        sourceType: 'script'
      }
    },
    {
      files: ['src/main/**/*.ts', 'src/preload/**/*.ts'],
      env: {
        node: true,
        browser: false
      },
      rules: {
        '@typescript-eslint/no-var-requires': 'off'
      }
    },
    {
      files: ['src/renderer/**/*.tsx', 'src/renderer/**/*.ts'],
      env: {
        browser: true,
        node: false
      }
    },
    {
      files: ['tests/**/*.ts', 'tests/**/*.tsx'],
      env: {
        jest: true
      },
      rules: {
        'no-console': 'off'
      }
    },
    {
      files: ['src/**/utils/logger.ts', 'src/**/utils/logger.tsx'],
      rules: {
        'no-console': 'off'
      }
    }
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    project: './tsconfig.eslint.json'
  },
  plugins: [
    '@typescript-eslint',
    'prettier'
  ],
  rules: {
    'prettier/prettier': 'error',
    '@typescript-eslint/no-unused-vars': ['warn', {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_'
    }],
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-empty-function': 'warn',
    '@typescript-eslint/no-non-null-assertion': 'warn',
    'no-console': 'error',
    'prefer-const': 'error',
    'no-var': 'error'
  },
  ignorePatterns: [
    'build/',
    'dist/',
    'node_modules/',
    '*.js',
    '*.d.ts'
  ]
};
