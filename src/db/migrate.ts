/**
 * 운영(Postgres) 마이그레이션: 서버가 시작할 때 `drizzle/` 의 SQL 중 아직 안 들어간 것만 적용한다.
 * - drizzle-kit 은 개발 도구라 운영 빌드(standalone)에 없다. 그래서 drizzle-orm 의 migrator 를 쓴다
 * - 이미 적용된 것은 drizzle 이 `drizzle.__drizzle_migrations` 표로 기억해 건너뛴다
 * - 실패하면 예외를 그대로 던져 서버가 뜨지 않게 한다 (반쯤 바뀐 표로 요청을 받지 않게)
 */
import {drizzle} from 'drizzle-orm/postgres-js';
import {migrate} from 'drizzle-orm/postgres-js/migrator';
import {existsSync} from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

export async function migratePostgres(url: string, folder = defaultFolder()): Promise<void> {
  if (!existsSync(path.join(folder, 'meta', '_journal.json'))) {
    throw new Error(`[tracker] 마이그레이션 폴더가 없습니다: ${folder}`);
  }
  // 마이그레이션은 연결 하나로 순서대로 (앱 연결 풀과 따로)
  const client = postgres(url, {max: 1, onnotice: () => {}});
  try {
    await migrate(drizzle(client), {migrationsFolder: folder});
  } finally {
    await client.end();
  }
}

function defaultFolder(): string {
  return process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), 'drizzle');
}
