'use server';

/** 설정 화면: 사이트 정보·전환 이벤트·채널(UTM 프리셋) */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {normalizeDestination, normalizeDomain} from '../redirect/destination';
import {requireRole} from '../session';
import {addPreset, removePreset, setConversionEvents, updateSite} from '../sites';

import {firstError} from './shared';

import type {ActionResult} from './shared';

const siteSchema = z.object({
  name: z.string().trim().min(1, '사이트 이름을 넣어 주세요.').max(60),
  domain: z.string().max(253),
  defaultDestination: z.string().max(2000),
});

export async function updateSiteAction(input: z.input<typeof siteSchema>): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user} = auth;
  const parsed = siteSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};

  const domain = parsed.data.domain.trim() ? normalizeDomain(parsed.data.domain) : null;
  if (parsed.data.domain.trim() && !domain)
    return {ok: false, error: '도메인 형식을 확인해 주세요. 예: example.com'};

  const destination = parsed.data.defaultDestination.trim()
    ? normalizeDestination(parsed.data.defaultDestination)
    : null;
  if (parsed.data.defaultDestination.trim() && !destination) {
    return {ok: false, error: '기본 목적지는 http:// 또는 https:// 로 시작해야 합니다.'};
  }

  await updateSite(getDb(), user.id, {
    name: parsed.data.name,
    domain,
    defaultDestination: destination,
  });
  revalidatePath('/', 'layout');
  return {ok: true};
}

/** 전환 이벤트: SDK 의 tracker.track('문의') 이름과 글자까지 같아야 한다 (대소문자·띄어쓰기 포함) */
const conversionEventsSchema = z.object({
  names: z
    .array(z.string().trim().min(1, '이름을 넣어 주세요.').max(100, '100자까지입니다.'))
    .max(20, '전환 이벤트는 20개까지입니다.'),
});

export async function setConversionEventsAction(
  input: z.input<typeof conversionEventsSchema>
): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user} = auth;
  const parsed = conversionEventsSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  await setConversionEvents(getDb(), user.id, [...new Set(parsed.data.names)]);
  revalidatePath('/', 'layout');
  return {ok: true};
}

const presetSchema = z.object({
  label: z.string().trim().min(1, '채널 이름을 넣어 주세요.').max(40),
  source: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{1,40}$/, 'utm_source 는 영문 소문자·숫자·_ . - 만 쓸 수 있습니다.'),
  medium: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{1,40}$/, 'utm_medium 은 영문 소문자·숫자·_ . - 만 쓸 수 있습니다.'),
});

export async function addPresetAction(input: z.input<typeof presetSchema>): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = presetSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  const result = await addPreset(getDb(), site.id, parsed.data);
  if (result === 'duplicate') return {ok: false, error: '같은 source·medium 채널이 이미 있습니다.'};
  revalidatePath('/settings');
  revalidatePath('/campaigns/new');
  return {ok: true};
}

export async function removePresetAction(input: {presetId: string}): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {site} = auth;
  const parsed = z.object({presetId: z.uuid()}).safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  await removePreset(getDb(), site.id, parsed.data.presetId);
  revalidatePath('/settings');
  revalidatePath('/campaigns/new');
  return {ok: true};
}
