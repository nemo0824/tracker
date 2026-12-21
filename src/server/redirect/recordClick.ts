/** 짧은 링크 한 번 누름: 링크 찾기 → 봇·고유 판정 → 클릭 기록 → 이동할 주소 */
import {and, desc, eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';

import {clicks, links, sites, user} from '@/db/schema';

import {CODE_PATTERN, isUniqueClick, visitorHash} from './clickRules';
import {buildDestination} from './destination';
import {detectDevice, detectInApp, isBot} from './userAgent';

import type {Db} from '@/db';

export interface ClickInput {
  code: string;
  userAgent: string;
  method: string;
  ip: string;
  country: string | null;
  now: Date;
  salt: string;
}

export interface ClickResult {
  location: string;
  isBot: boolean;
  isUnique: boolean;
}

type LinkRow = typeof links.$inferSelect;

/** 코드로 링크 찾기. 없거나 형식이 틀리거나 주인이 승인 상태(active)가 아니면 null → 404 */
async function findActiveLink(db: Db, code: string): Promise<LinkRow | null> {
  if (!CODE_PATTERN.test(code)) return null;
  // 정지된 회원의 링크는 없는 링크처럼 404
  const [row] = await db
    .select({link: links, ownerStatus: user.status})
    .from(links)
    .innerJoin(sites, eq(links.siteId, sites.id))
    .innerJoin(user, eq(sites.ownerId, user.id))
    .where(eq(links.code, code))
    .limit(1);
  if (!row || row.ownerStatus !== 'active') return null;
  return row.link;
}

function locationFor(link: LinkRow, clickId: string | null): string {
  return buildDestination(
    link.destinationUrl,
    {
      source: link.utmSource,
      medium: link.utmMedium,
      campaign: link.utmCampaign,
      content: link.utmContent,
      term: link.utmTerm,
    },
    clickId
  );
}

/**
 * 기록 없이 이동할 주소만 (요청 제한에 걸린 경우).
 * 손님은 막지 않고 숫자에만 안 잡힌다. 클릭 ID 가 없으니 tk_cid 도 안 붙는다.
 */
export async function resolveLinkLocation(db: Db, code: string): Promise<string | null> {
  const link = await findActiveLink(db, code);
  return link ? locationFor(link, null) : null;
}

/** 없는 코드면 null. 보관한 링크도 계속 이동시킨다 (이미 뿌린 링크 보호) */
export async function recordClick(db: Db, input: ClickInput): Promise<ClickResult | null> {
  const link = await findActiveLink(db, input.code);
  if (!link) return null;

  const bot = isBot(input.userAgent, input.method);
  const hash = visitorHash({
    salt: input.salt,
    ip: input.ip,
    userAgent: input.userAgent,
    now: input.now,
  });

  let unique = false;
  if (!bot) {
    // 같은 링크·같은 기기의 가장 최근 사람 클릭 (인덱스 clicks_link_visitor_time_idx)
    const [previous] = await db
      .select({occurredAt: clicks.occurredAt})
      .from(clicks)
      .where(and(eq(clicks.linkId, link.id), eq(clicks.visitorHash, hash), eq(clicks.isBot, false)))
      .orderBy(desc(clicks.occurredAt))
      .limit(1);
    unique = isUniqueClick(previous?.occurredAt ?? null, input.now);
  }

  const clickId = randomUUID();
  await db.insert(clicks).values({
    linkId: link.id,
    occurredAt: input.now,
    clickId,
    visitorHash: hash,
    isBot: bot,
    isUnique: unique,
    country: input.country,
    device: detectDevice(input.userAgent),
    inApp: detectInApp(input.userAgent),
  });

  return {location: locationFor(link, clickId), isBot: bot, isUnique: unique};
}
