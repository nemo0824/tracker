import react from '@vitejs/plugin-react';
import path from 'node:path';
import {defineConfig} from 'vitest/config';

/**
 * 서버 로직 테스트는 node 환경. DB 는 테스트마다 메모리 PGlite 를 새로 띄운다 (src/test/db.ts)
 * 화면(컴포넌트) 테스트는 파일 맨 위에 `@vitest-environment jsdom` 을 적어 브라우저 흉내 환경으로 돌린다
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {'@': path.resolve(__dirname, 'src')},
  },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // 디자인시스템 패키지는 TS 소스 그대로 배포된다 → vitest 가 직접 변환해야 읽힌다
    server: {deps: {inline: [/@nemo0824\//]}},
  },
});
