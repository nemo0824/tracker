/** 그래프 메모: 캠페인 차트의 날짜에 다는 한 줄. 모든 함수는 사이트 범위로 좁힌다 */
import {and, asc, eq} from 'drizzle-orm';

import {campaigns, chartNotes} from '@/db/schema';

import type {Db} from '@/db';

export const MAX_NOTE_LENGTH = 60;
export const MAX_NOTES_PER_CAMPAIGN = 50;

export interface ChartNote {
  id: string;
  day: string;
  text: string;
}

export async function listChartNotes(
  db: Db,
  siteId: string,
  campaignId: string
): Promise<ChartNote[]> {
  return db
    .select({id: chartNotes.id, day: chartNotes.day, text: chartNotes.text})
    .from(chartNotes)
    .where(and(eq(chartNotes.siteId, siteId), eq(chartNotes.campaignId, campaignId)))
    .orderBy(asc(chartNotes.day), asc(chartNotes.createdAt));
}

export type AddNoteResult = {ok: true; id: string} | {ok: false; reason: 'not-found' | 'too-many'};

/** 남의 캠페인에는 달 수 없다 (캠페인이 이 사이트 것인지 먼저 확인) */
export async function addChartNote(
  db: Db,
  siteId: string,
  input: {campaignId: string; day: string; text: string}
): Promise<AddNoteResult> {
  const [campaign] = await db
    .select({id: campaigns.id})
    .from(campaigns)
    .where(and(eq(campaigns.id, input.campaignId), eq(campaigns.siteId, siteId)));
  if (!campaign) return {ok: false, reason: 'not-found'};
  const existing = await listChartNotes(db, siteId, input.campaignId);
  if (existing.length >= MAX_NOTES_PER_CAMPAIGN) return {ok: false, reason: 'too-many'};
  const [row] = await db
    .insert(chartNotes)
    .values({siteId, campaignId: input.campaignId, day: input.day, text: input.text})
    .returning({id: chartNotes.id});
  return {ok: true, id: row!.id};
}

export async function removeChartNote(db: Db, siteId: string, noteId: string): Promise<boolean> {
  const deleted = await db
    .delete(chartNotes)
    .where(and(eq(chartNotes.id, noteId), eq(chartNotes.siteId, siteId)))
    .returning({campaignId: chartNotes.campaignId});
  return deleted.length > 0;
}
