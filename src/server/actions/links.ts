'use server';

/** 짧은 링크: 목적지 바꾸기·보관 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {setLinkArchived, updateLinkDestination} from '../campaigns';
import {requireRole} from '../session';

import {destinationSchema, firstError} from './shared';

import type {ActionResult} from './shared';

export async function updateLinkDestinationAction(input: {
  linkId: string;
  destination: string;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({linkId: z.uuid(), destination: destinationSchema}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const changed = await updateLinkDestination(
    getDb(),
    site.id,
    parsed.data.linkId,
    parsed.data.destination
  );
  if (!changed) return {ok: false, error: '링크를 찾지 못했습니다.'};
  revalidatePath('/campaigns', 'layout');
  return {ok: true};
}

export async function setLinkArchivedAction(input: {
  linkId: string;
  archived: boolean;
}): Promise<ActionResult> {
  const auth = await requireRole('editor');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({linkId: z.uuid(), archived: z.boolean()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const changed = await setLinkArchived(getDb(), site.id, parsed.data.linkId, parsed.data.archived);
  if (!changed) return {ok: false, error: '링크를 찾지 못했습니다.'};
  revalidatePath('/campaigns', 'layout');
  return {ok: true};
}
