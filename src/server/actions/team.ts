'use server';

/** 팀: 회사 구글 계정 자동 참여 · 팀원 역할 (주인만) */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {requireRole} from '../session';
import {changeTeamMember, setTeamDomain} from '../team';

import {firstError} from './shared';

import type {ActionResult} from './shared';

export async function setTeamDomainAction(input: {enabled: boolean}): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const parsed = z.object({enabled: z.boolean()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const result = await setTeamDomain(getDb(), auth.site.id, auth.user.id, parsed.data.enabled);
  if (result === 'no-hosted-domain') {
    return {
      ok: false,
      error: '회사 구글 계정(구글 워크스페이스)으로 로그인한 주인만 팀을 열 수 있습니다.',
    };
  }
  if (result === 'taken')
    return {ok: false, error: '이 회사 도메인은 이미 다른 사이트가 쓰고 있습니다.'};
  revalidatePath('/settings');
  return {ok: true};
}

const teamMemberSchema = z.object({
  userId: z.string().min(1).max(100),
  next: z.enum(['editor', 'viewer', 'removed']),
});

export async function changeTeamMemberAction(
  input: z.input<typeof teamMemberSchema>
): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const parsed = teamMemberSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  if (parsed.data.userId === auth.user.id) return {ok: false, error: '내 역할은 바꿀 수 없습니다.'};
  const changed = await changeTeamMember(
    getDb(),
    auth.site.id,
    parsed.data.userId,
    parsed.data.next
  );
  if (!changed) return {ok: false, error: '팀원을 찾지 못했습니다.'};
  revalidatePath('/settings');
  return {ok: true};
}
