/** 테스트용 DB: 메모리 PGlite + 실제 마이그레이션 SQL 적용 */

import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {migrate} from 'drizzle-orm/pglite/migrator';
import path from 'node:path';

import * as schema from '@/db/schema';
import {ensureSite} from '@/server/sites';

import type {Db} from '@/db';

export async function createTestDb(): Promise<{db: Db; close: () => Promise<void>}> {
  const client = new PGlite();
  const db = drizzle(client, {schema});
  await migrate(db, {migrationsFolder: path.resolve(__dirname, '../../drizzle')});
  return {db, close: () => client.close()};
}

/** 사용자 1명 + 사이트(기본 채널 포함). 기본은 승인된 회원 */
export async function seedUser(
  db: Db,
  id = 'user-1',
  status: 'pending' | 'active' | 'suspended' = 'active'
) {
  await db.insert(schema.user).values({id, name: id, email: `${id}@example.com`, status});
  return ensureSite(db, id);
}
