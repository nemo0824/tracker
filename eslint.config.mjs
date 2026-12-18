import {next} from '@nemo0824/eslint-config/next';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import prettierPlugin from 'eslint-plugin-prettier';

// eslint-config-next 가 등록한 import 플러그인 객체를 그대로 쓴다(다른 객체로 다시 등록하면 충돌)
const importPlugin = next.find((config) => config.plugins?.import)?.plugins.import;

const config = [
  // nemo 공용 설정(eslint-config-next + 토큰 검사 규칙)
  ...next,
  // 무시할 패턴
  {
    ignores: ['.next', 'node_modules', '*.gen.ts', 'next-env.d.ts', 'public/sdk.js'],
  },
  // 프로젝트별 규칙 오버라이드
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    plugins: {
      import: importPlugin,
    },
    rules: {
      // 타입 import 분리 강제 (import type { ... } 사용)
      '@typescript-eslint/consistent-type-imports': ['warn', {fixStyle: 'separate-type-imports'}],
      // @typescript-eslint/consistent-type-imports와 충돌로 제거
      // (https://github.com/typescript-eslint/typescript-eslint/issues/2315)
      'no-duplicate-imports': 'off',
      // _ 로 시작하는 인자·변수는 "의도적으로 안 씀" 표시(nemo base 설정과 같게)
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_'},
      ],
      // import 순서 정렬
      'import/order': [
        'warn',
        {
          groups: [
            ['builtin', 'external'],
            'internal',
            'parent',
            'sibling',
            'index',
            'object',
            'type',
          ],
          pathGroups: [
            {
              pattern: '{react*,react*/**}',
              group: 'external',
              position: 'before',
            },
            {
              pattern: '@/**',
              group: 'internal',
              position: 'after',
            },
            {
              pattern: '*.css',
              group: 'index',
              position: 'after',
            },
          ],
          pathGroupsExcludedImportTypes: ['builtin', 'type'],
          'newlines-between': 'always',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
          warnOnUnassignedImports: true,
        },
      ],
    },
  },
  // import 확장자 규칙 (ESM 호환)
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
    plugins: {
      import: importPlugin,
    },
    settings: {
      'import/resolver': {
        typescript: true,
        node: true,
      },
    },
    rules: {
      'import/extensions': [
        'error',
        'ignorePackages',
        {
          ts: 'never',
          tsx: 'never',
          js: 'always',
          jsx: 'always',
          mjs: 'always',
          cjs: 'always',
        },
      ],
    },
  },
  // Prettier 통합 - 포맷팅 규칙 위반시 warning 표시
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    plugins: {
      prettier: prettierPlugin,
    },
    rules: {
      'prettier/prettier': 'warn',
    },
  },
  // Prettier 규칙 충돌 방지 - 반드시 마지막에 위치
  eslintConfigPrettier,
];

export default config;
