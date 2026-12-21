'use server';

/**
 * 화면에서 부르는 서버 액션. 모두 로그인 필수 + 입력 검증(zod) + 내 사이트 범위.
 * 실패는 throw 대신 {ok:false, error} 로 돌려 화면이 메시지를 보여 준다
 */
import {revalidatePath} from 'next/cache';
import {z} from 'zod';

import {getDb} from '@/db';

import {
  addCampaignChannels,
  createCampaignWithLinks,
  renameCampaign,
  setCampaignArchived,
  setLinkArchived,
  updateCampaignNote,
  updateLinkDestination,
} from './campaigns';
import {MAX_NOTE_LENGTH, addChartNote, removeChartNote} from './chartNotes';
import {rotateMemberKey, setMemberStatus} from './members';
import {normalizeDestination, normalizeDomain} from './redirect/destination';
import {createRateLimiter} from './redirect/rateLimit';
import {parseStoredSetting, reportSettingSchema, sendReport} from './report/channels';
import {deliverableAddress, mailConfigured} from './report/mail';
import {REPORT_FREQUENCIES, isReportFrequency} from './report/period';
import {formatWeeklyReport, weeklyNumbers} from './report/weekly';
import {requireRole, requireSuperAdmin} from './session';
import {createShareLink, revokeShareLink} from './share';
import {
  addPreset,
  ensureSite,
  removePreset,
  setConversionEvents,
  setReportFrequency,
  setReportSetting,
  updateSite,
} from './sites';
import {changeTeamMember, setTeamDomain} from './team';
import {getPublicBaseUrl} from './urls';

export type ActionResult<T = undefined> =
  (T extends undefined ? {ok: true} : {ok: true; data: T}) | {ok: false; error: string};

const destinationSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeDestination(value);
  if (!normalized) {
    ctx.addIssue({
      code: 'custom',
      message: 'http:// 또는 https:// 로 시작하는 주소를 넣어 주세요.',
    });
    return z.NEVER;
  }
  return normalized;
});

const firstError = (error: z.ZodError) => error.issues[0]?.message ?? '입력값을 확인해 주세요.';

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

/* ───── 그래프 메모 ───── */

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

/* ───── 공유 링크 ───── */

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

/* ───── 정기 리포트 ───── */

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

/* ───── 슈퍼어드민 전용: 회원 승인·정지, API 키 발급. 매번 서버에서 관리자 여부를 다시 확인한다 ───── */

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

/* ───── 팀: 회사 구글 계정 자동 참여 · 팀원 역할 (주인만) ───── */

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
