'use server';

/** 그래프 메모 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {MAX_NOTE_LENGTH, addChartNote, removeChartNote} from '../chartNotes';
import {requireRole} from '../session';

import {firstError} from './shared';

import type {ActionResult} from './shared';

const KST_DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export async function addChartNoteAction(input: {
  campaignId: string;
  day: string;
  text: string;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z
    .object({
      campaignId: z.uuid(),
      day: z.string().regex(KST_DAY, '날짜를 골라 주세요.'),
      text: z
        .string()
        .trim()
        .min(1, '메모를 넣어 주세요.')
        .max(MAX_NOTE_LENGTH, `메모는 ${MAX_NOTE_LENGTH}자까지입니다.`),
    })
    .safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const result = await addChartNote(getDb(), site.id, parsed.data);
  if (!result.ok) {
    return {
      ok: false,
      error:
        result.reason === 'too-many'
          ? '메모는 캠페인당 50개까지입니다.'
          : '캠페인을 찾지 못했습니다.',
    };
  }
  revalidatePath(`/campaigns/${parsed.data.campaignId}`);
  return {ok: true};
}

export async function removeChartNoteAction(input: {noteId: string}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({noteId: z.uuid()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  if (!(await removeChartNote(getDb(), site.id, parsed.data.noteId))) {
    return {ok: false, error: '메모를 찾지 못했습니다.'};
  }
  revalidatePath('/campaigns', 'layout');
  return {ok: true};
}
