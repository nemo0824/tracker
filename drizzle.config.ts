import {defineConfig} from 'drizzle-kit';
import {existsSync, mkdirSync} from 'node:fs';

// Next 처럼 .env.local 을 읽는다 (drizzle-kit 은 스스로 읽지 않는다)
if (existsSync('.env.local')) process.loadEnvFile('.env.local');

/**
 * 마이그레이션 설정.
 * - DATABASE_URL 이 있으면 그 Postgres 에, 없으면 로컬 PGlite 폴더(.data/pglite)에 적용한다
 * - `pnpm db:generate` 스키마 → SQL 파일, `pnpm db:migrate` SQL 파일 → DB
 * - PGlite 는 한 프로세스만 열 수 있다. 개발 서버가 떠 있으면 끄고 마이그레이션한다
 */
const url = process.env.DATABASE_URL;
const pgliteDir = process.env.PGLITE_DIR ?? './.data/pglite';
if (!url) mkdirSync(pgliteDir, {recursive: true});

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  ...(url ? {dbCredentials: {url}} : {driver: 'pglite', dbCredentials: {url: pgliteDir}}),
});
