'use server';

/** 캠페인: 만들기·이름·메모·보관·채널 추가 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {
  addCampaignChannels,
  createCampaignWithLinks,
  renameCampaign,
  setCampaignArchived,
  updateCampaignNote,
} from '../campaigns';
import {requireRole} from '../session';

import {destinationSchema, firstError} from './shared';

import type {ActionResult} from './shared';

const createCampaignSchema = z.object({
  name: z.string().trim().min(1, '캠페인 이름을 넣어 주세요.').max(100, '이름은 100자까지입니다.'),
  destination: destinationSchema,
  presetIds: z.array(z.uuid()).min(1, '채널을 하나 이상 골라 주세요.').max(30),
  note: z.string().trim().max(500).optional(),
});

export async function createCampaignAction(
  input: z.input<typeof createCampaignSchema>
): Promise<ActionResult<{campaignId: string}>> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = createCampaignSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};

  const result = await createCampaignWithLinks(getDb(), site.id, {
    ...parsed.data,
    note: parsed.data.note || null,
  });
  if (!result.ok)
    return {ok: false, error: '고른 채널을 찾지 못했습니다. 새로고침 후 다시 골라 주세요.'};
  revalidatePath('/campaigns');
  return {ok: true, data: {campaignId: result.campaignId}};
}

export async function updateCampaignNoteAction(input: {
  campaignId: string;
  note: string;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z
    .object({campaignId: z.uuid(), note: z.string().trim().max(500, '메모는 500자까지입니다.')})
    .safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const changed = await updateCampaignNote(
    getDb(),
    site.id,
    parsed.data.campaignId,
    parsed.data.note || null
  );
  if (!changed) return {ok: false, error: '캠페인을 찾지 못했습니다.'};
  revalidatePath(`/campaigns/${parsed.data.campaignId}`);
  return {ok: true};
}

const campaignNameSchema = z
  .string()
  .trim()
  .min(1, '캠페인 이름을 넣어 주세요.')
  .max(100, '이름은 100자까지입니다.');

/** 이름만 바꾼다 (utm_campaign 값은 그대로) */
export async function renameCampaignAction(input: {
  campaignId: string;
  name: string;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({campaignId: z.uuid(), name: campaignNameSchema}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const changed = await renameCampaign(getDb(), site.id, parsed.data.campaignId, parsed.data.name);
  if (!changed) return {ok: false, error: '캠페인을 찾지 못했습니다.'};
  revalidatePath('/campaigns', 'layout');
  return {ok: true};
}

/** 보관·복원. 보관해도 링크는 계속 이동한다 */
export async function setCampaignArchivedAction(input: {
  campaignId: string;
  archived: boolean;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({campaignId: z.uuid(), archived: z.boolean()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const changed = await setCampaignArchived(
    getDb(),
    site.id,
    parsed.data.campaignId,
    parsed.data.archived
  );
  if (!changed) return {ok: false, error: '캠페인을 찾지 못했습니다.'};
  revalidatePath('/campaigns', 'layout');
  return {ok: true};
}

/** 이미 있는 캠페인에 채널 추가 → 추가한 링크 수 */
export async function addCampaignChannelsAction(input: {
  campaignId: string;
  presetIds: string[];
  destination: string;
}): Promise<ActionResult<{added: number}>> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z
    .object({
      campaignId: z.uuid(),
      presetIds: z.array(z.uuid()).min(1, '채널을 하나 이상 골라 주세요.').max(30),
      destination: destinationSchema,
    })
    .safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const result = await addCampaignChannels(getDb(), site.id, parsed.data.campaignId, {
    presetIds: parsed.data.presetIds,
    destination: parsed.data.destination,
  });
  if (!result.ok) {
    return {
      ok: false,
      error:
        result.reason === 'not-found'
          ? '캠페인을 찾지 못했습니다.'
          : '추가할 새 채널이 없습니다. 이미 있는 채널은 건너뜁니다.',
    };
  }
  revalidatePath('/campaigns', 'layout');
  return {ok: true, data: {added: result.added}};
}
