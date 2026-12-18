/**
 * 공유 링크: 로그인 없이 캠페인 리포트를 읽는 주소(/share/토큰).
 * - 토큰은 추측할 수 없는 무작위 32자(24바이트). 캠페인당 1개, 새로 만들면 이전 주소는 끊긴다
 * - 주인이 승인 상태가 아니면(대기·정지) 열리지 않는다
 */
import {and, eq} from 'drizzle-orm';
import {randomBytes} from 'node:crypto';

import {campaigns, shareLinks, sites, user} from '@/db/schema';

import type {Db} from '@/db';

export function generateShareToken(): string {
  return randomBytes(24).toString('base64url');
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export async function getShareToken(
  db: Db,
  siteId: string,
  campaignId: string
): Promise<string | null> {
  const [row] = await db
    .select({token: shareLinks.token})
    .from(shareLinks)
    .where(and(eq(shareLinks.siteId, siteId), eq(shareLinks.campaignId, campaignId)));
  return row?.token ?? null;
}

/** 새 공유 주소를 만든다(있던 주소는 끊는다). 남의 캠페인이면 null */
export async function createShareLink(
  db: Db,
  siteId: string,
  campaignId: string
): Promise<string | null> {
  const [campaign] = await db
    .select({id: campaigns.id})
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)));
  if (!campaign) return null;
  const token = generateShareToken();
  await db.transaction(async (tx) => {
    await tx.delete(shareLinks).where(eq(shareLinks.campaignId, campaignId));
    await tx.insert(shareLinks).values({token, siteId, campaignId});
  });
  return token;
}

export async function revokeShareLink(
  db: Db,
  siteId: string,
  campaignId: string
): Promise<boolean> {
  const deleted = await db
    .delete(shareLinks)
    .where(and(eq(shareLinks.siteId, siteId), eq(shareLinks.campaignId, campaignId)))
    .returning({token: shareLinks.token});
  return deleted.length > 0;
}

/** 공유 화면용: 토큰 → 그 캠페인 하나. 모양이 틀리거나, 끊겼거나, 주인이 승인 상태가 아니면 null */
export async function resolveShareToken(
  db: Db,
  token: string
): Promise<{siteId: string; campaignId: string} | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const [row] = await db
    .select({
      siteId: shareLinks.siteId,
      campaignId: shareLinks.campaignId,
      ownerStatus: user.status,
    })
    .from(shareLinks)
    .innerJoin(sites, eq(sites.id, shareLinks.siteId))
    .innerJoin(user, eq(user.id, sites.ownerId))
    .where(eq(shareLinks.token, token));
  if (!row || row.ownerStatus !== 'active') return null;
  return {siteId: row.siteId, campaignId: row.campaignId};
}
