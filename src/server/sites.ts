/** 사이트·UTM 프리셋. 모든 함수는 소유자(ownerId)로 범위를 좁힌다 */
import {and, asc, eq, sql} from 'drizzle-orm';
import {randomBytes} from 'node:crypto';

import {siteMembers, sites, utmPresets} from '@/db/schema';

import {toStoredConfig} from './report/channels';

import type {ReportSetting} from './report/channels';
import type {ReportFrequency} from './report/period';
import type {Db} from '@/db';

/** 가입 직후 만들어 두는 기본 채널 */
export const DEFAULT_PRESETS: ReadonlyArray<{label: string; source: string; medium: string}> = [
  {label: '인스타그램', source: 'instagram', medium: 'social'},
  {label: '유튜브', source: 'youtube', medium: 'video'},
  {label: '네이버 블로그', source: 'naver_blog', medium: 'blog'},
  {label: '카카오톡', source: 'kakao', medium: 'messenger'},
  {label: 'QR 코드', source: 'qr', medium: 'offline'},
];

export function generateApiKey(): string {
  return `tk_${randomBytes(18).toString('base64url')}`;
}

export type Site = typeof sites.$inferSelect;
export type UtmPreset = typeof utmPresets.$inferSelect;

/** 내 사이트. 없으면 기본 채널과 함께 만든다 (사용자당 사이트 1개, 1단계 기준) */
export async function ensureSite(db: Db, ownerId: string): Promise<Site> {
  const [existing] = await db
    .select()
    .from(sites)
    .where(eq(sites.ownerId, ownerId))
    .orderBy(asc(sites.createdAt))
    .limit(1);
  if (existing) return existing;

  // 가입 훅과 첫 화면 요청이 동시에 와도 사이트가 2개 생기지 않게, 사용자별 잠금을 잡고 다시 확인한다
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`);
    const [again] = await tx.select().from(sites).where(eq(sites.ownerId, ownerId)).limit(1);
    if (again) return again;
    const [site] = await tx
      .insert(sites)
      .values({ownerId, name: '내 사이트', apiKey: generateApiKey()})
      .returning();
    if (!site) throw new Error('사이트를 만들지 못했습니다');
    // 팀 역할표에도 주인으로 올려 둔다 (server/team.ts 가 이 표로 사이트·역할을 찾는다)
    await tx.insert(siteMembers).values({siteId: site.id, userId: ownerId, role: 'owner'});
    await tx.insert(utmPresets).values(DEFAULT_PRESETS.map((p) => ({...p, siteId: site.id})));
    return site;
  });
}

export async function listPresets(db: Db, siteId: string): Promise<UtmPreset[]> {
  return db
    .select()
    .from(utmPresets)
    .where(eq(utmPresets.siteId, siteId))
    .orderBy(asc(utmPresets.createdAt), asc(utmPresets.label));
}

export async function updateSite(
  db: Db,
  ownerId: string,
  input: {name: string; domain: string | null; defaultDestination: string | null}
): Promise<void> {
  await db.update(sites).set(input).where(eq(sites.ownerId, ownerId));
}

/** 정기 리포트 받을 곳. null 이면 끈다 */
export async function setReportSetting(
  db: Db,
  ownerId: string,
  setting: ReportSetting | null
): Promise<void> {
  await db
    .update(sites)
    .set(
      setting
        ? {reportChannel: setting.channel, reportConfig: toStoredConfig(setting)}
        : {reportChannel: null, reportConfig: null, reportLastSentAt: null}
    )
    .where(eq(sites.ownerId, ownerId));
}

/** 정기 리포트 주기. 마지막 발송 시각은 그대로 둔다 → 바꾼 주기의 "이번 주기에 이미 보냈나" 로 판단 */
export async function setReportFrequency(
  db: Db,
  ownerId: string,
  frequency: ReportFrequency
): Promise<void> {
  await db.update(sites).set({reportFrequency: frequency}).where(eq(sites.ownerId, ownerId));
}

/** 전환으로 셀 이벤트 이름 목록을 통째로 바꾼다 */
export async function setConversionEvents(db: Db, ownerId: string, names: string[]): Promise<void> {
  await db.update(sites).set({conversionEvents: names}).where(eq(sites.ownerId, ownerId));
}

export async function rotateApiKey(db: Db, ownerId: string): Promise<string> {
  const apiKey = generateApiKey();
  await db.update(sites).set({apiKey}).where(eq(sites.ownerId, ownerId));
  return apiKey;
}

export async function addPreset(
  db: Db,
  siteId: string,
  input: {label: string; source: string; medium: string}
): Promise<'ok' | 'duplicate'> {
  const inserted = await db
    .insert(utmPresets)
    .values({...input, siteId})
    .onConflictDoNothing()
    .returning({id: utmPresets.id});
  return inserted.length ? 'ok' : 'duplicate';
}

export async function removePreset(db: Db, siteId: string, presetId: string): Promise<void> {
  await db
    .delete(utmPresets)
    .where(and(eq(utmPresets.id, presetId), eq(utmPresets.siteId, siteId)));
}
