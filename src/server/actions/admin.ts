'use server';

/** 슈퍼어드민 전용: 회원 승인·정지, API 키 발급. 매번 서버에서 관리자 여부를 다시 확인한다 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {rotateMemberKey, setMemberStatus} from '../members';
import {requireSuperAdmin} from '../session';
import {ensureSite} from '../sites';

import {firstError} from './shared';

import type {ActionResult} from './shared';

const memberStatusSchema = z.object({
  userId: z.string().min(1).max(100),
  status: z.enum(['active', 'suspended']),
});

export async function setMemberStatusAction(
  input: z.input<typeof memberStatusSchema>
): Promise<ActionResult> {
  const admin = await requireSuperAdmin();
  const parsed = memberStatusSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  if (parsed.data.userId === admin.id)
    return {ok: false, error: '내 계정의 상태는 바꿀 수 없습니다.'};
  const changed = await setMemberStatus(getDb(), parsed.data.userId, parsed.data.status);
  if (!changed) return {ok: false, error: '회원을 찾지 못했습니다.'};
  // 승인하면 그 회원의 사이트·API 키를 바로 만든다 (가입 때는 만들지 않는다 — server/auth.ts)
  if (parsed.data.status === 'active') await ensureSite(getDb(), parsed.data.userId);
  revalidatePath('/admin');
  return {ok: true};
}

export async function rotateMemberKeyAction(input: {
  userId: string;
}): Promise<ActionResult<{apiKey: string}>> {
  await requireSuperAdmin();
  const parsed = z.object({userId: z.string().min(1).max(100)}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const apiKey = await rotateMemberKey(getDb(), parsed.data.userId);
  if (!apiKey) return {ok: false, error: '회원의 사이트를 찾지 못했습니다.'};
  revalidatePath('/admin');
  revalidatePath('/settings');
  return {ok: true, data: {apiKey}};
}
