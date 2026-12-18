/**
 * DB 연결 하나를 앱 전체가 같이 쓴다.
 * - DATABASE_URL 이 있으면 Postgres(postgres.js), 없으면 로컬 PGlite(파일 폴더)
 * - 테이블은 `pnpm db:migrate` 로 만든다 (dev 스크립트가 먼저 실행한다)
 * - 개발 중 코드가 다시 읽혀도 연결이 늘지 않게 globalThis 에 보관한다
 */
import {PGlite} from '@electric-sql/pglite';
import {drizzle as drizzlePglite} from 'drizzle-orm/pglite';
import {drizzle as drizzlePostgres} from 'drizzle-orm/postgres-js';
import {mkdirSync} from 'node:fs';
import postgres from 'postgres';

import * as schema from './schema';

import type {PgDatabase, PgQueryResultHKT} from 'drizzle-orm/pg-core';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as {trackerDb?: Db};

function createDb(): Db {
  const url = process.env.DATABASE_URL;
  if (url) {
    return drizzlePostgres(postgres(url, {max: 10}), {schema});
  }
  const dir = process.env.PGLITE_DIR ?? './.data/pglite';
  mkdirSync(dir, {recursive: true});
  const client = new PGlite(dir);
  return drizzlePglite(client, {schema});
}

/** 처음 부를 때 연결을 만든다 (빌드 중에는 만들지 않게 지연) */
export function getDb(): Db {
  globalForDb.trackerDb ??= createDb();
  return globalForDb.trackerDb;
}

export {schema};
