'use server';

/** 공유 링크: 만들기(새 주소로 바꾸기)·끊기 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {requireRole} from '../session';
import {createShareLink, revokeShareLink} from '../share';

import {firstError} from './shared';

import type {ActionResult} from './shared';

export async function createShareLinkAction(input: {
  campaignId: string;
}): Promise<ActionResult<{token: string}>> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({campaignId: z.uuid()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const token = await createShareLink(getDb(), site.id, parsed.data.campaignId);
  if (!token) return {ok: false, error: '캠페인을 찾지 못했습니다.'};
  revalidatePath(`/campaigns/${parsed.data.campaignId}`);
  return {ok: true, data: {token}};
}

export async function revokeShareLinkAction(input: {campaignId: string}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({campaignId: z.uuid()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  await revokeShareLink(getDb(), site.id, parsed.data.campaignId);
  revalidatePath(`/campaigns/${parsed.data.campaignId}`);
  return {ok: true};
}
