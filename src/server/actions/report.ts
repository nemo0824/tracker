'use server';

/** 정기 리포트: 받을 곳·주기·시험 발송 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {createRateLimiter} from '../redirect/rateLimit';
import {parseStoredSetting, reportSettingSchema, sendReport} from '../report/channels';
import {deliverableAddress, mailConfigured} from '../report/mail';
import {REPORT_FREQUENCIES, isReportFrequency} from '../report/period';
import {formatWeeklyReport, weeklyNumbers} from '../report/weekly';
import {requireRole} from '../session';
import {setReportFrequency, setReportSetting} from '../sites';
import {getPublicBaseUrl} from '../urls';

import {firstError} from './shared';

import type {ActionResult} from './shared';

/** 시험 발송은 회원당 1분에 3번까지 (받는 쪽 도배 방지) */
const testSendLimiter = createRateLimiter({limit: 3, windowMs: 60_000});

export async function saveReportSettingAction(
  input: z.input<typeof reportSettingSchema>
): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user} = auth;
  const parsed = reportSettingSchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: firstError(parsed.error)};
  if (parsed.data.channel === 'email') {
    if (!mailConfigured()) return {ok: false, error: '서버에 메일 발송 설정(SMTP)이 없습니다.'};
    if (!deliverableAddress(user.email)) {
      return {
        ok: false,
        error: '이 계정은 받을 수 있는 메일 주소가 없습니다. 구글 계정으로 써 주세요.',
      };
    }
  }
  await setReportSetting(getDb(), user.id, parsed.data);
  revalidatePath('/settings');
  return {ok: true};
}

export async function clearReportSettingAction(): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user} = auth;
  await setReportSetting(getDb(), user.id, null);
  revalidatePath('/settings');
  return {ok: true};
}

const reportFrequencySchema = z.enum(REPORT_FREQUENCIES);

export async function setReportFrequencyAction(
  input: z.input<typeof reportFrequencySchema>
): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user} = auth;
  const parsed = reportFrequencySchema.safeParse(input);
  if (!parsed.success) return {ok: false, error: '주기를 다시 골라 주세요.'};
  await setReportFrequency(getDb(), user.id, parsed.data);
  revalidatePath('/settings');
  return {ok: true};
}

/** 저장된 채널로 지금 리포트를 한 번 보낸다 (고른 주기의 기간 · 마지막 발송 시각은 바꾸지 않는다) */
export async function sendTestReportAction(): Promise<ActionResult> {
  const auth = await requireRole('owner');
  if ('error' in auth) return {ok: false, error: auth.error};
  const {user, site} = auth;
  const setting = parseStoredSetting(site.reportChannel, site.reportConfig);
  if (!setting) return {ok: false, error: '먼저 받을 곳을 저장해 주세요.'};
  if (!testSendLimiter.take(user.id)) {
    return {ok: false, error: '잠시 뒤 다시 시도해 주세요. (1분에 3번까지)'};
  }
  const db = getDb();
  const text = formatWeeklyReport(
    site.name,
    await weeklyNumbers(
      db,
      site.id,
      new Date(),
      isReportFrequency(site.reportFrequency) ? site.reportFrequency : 'weekly'
    ),
    await getPublicBaseUrl()
  );
  const result = await sendReport(setting, `(시험 발송) ${text}`, {recipient: user.email});
  return result.ok ? {ok: true} : {ok: false, error: result.error};
}
