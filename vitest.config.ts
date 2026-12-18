import path from 'node:path';
import {defineConfig} from 'vitest/config';

/** 서버 로직 테스트. DB 는 테스트마다 메모리 PGlite 를 새로 띄운다 (src/test/db.ts) */
export default defineConfig({
  resolve: {
    alias: {'@': path.resolve(__dirname, 'src')},
  },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.{ts,tsx}'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
