/**
 * `/api/collect` 의 규칙들 (DB 없이 테스트할 수 있는 순수 함수).
 * 기준은 tracker-sdk `src/contract.ts` (PROTOCOL_VERSION 2). 클라이언트가 정리해서 보내도 서버가 다시 정리한다
 * — 예전 서버는 요청 본문을 그대로 저장해서 숫자를 조작할 수 있었다.
 */
import {z} from 'zod';

export const PROTOCOL_VERSION = 2;

/** 본문 최대 크기. SDK 한 번 전송은 보통 몇 KB */
export const MAX_BODY_BYTES = 32 * 1024;

/** 이 시간 넘게 미래거나, 이 기간 넘게 과거인 시각은 서버 시각으로 바꾼다 (기기 시계가 틀린 경우) */
const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_PAST_MS = 7 * 24 * 60 * 60 * 1000;

/** 페이지 하나의 참여 시간 상한 (탭을 며칠 켜 둔 경우 평균이 망가지지 않게) */
export const MAX_ENGAGEMENT_MS = 6 * 60 * 60 * 1000;

/** GA4 참여 세션: 10초 이상 머물렀거나 2페이지 이상 봤으면 참여 */
export const ENGAGED_MIN_MS = 10_000;
export const ENGAGED_MIN_PAGEVIEWS = 2;

const shortText = (max: number) => z.string().trim().max(max);
const epochMs = z.number().int().nonnegative();

/** 우리가 만드는 클릭 ID 는 UUID(36자)다. 넉넉히 잡은 상한 */
const MAX_CLICK_ID_LENGTH = 64;

/**
 * 클릭 ID 는 길다고 요청을 거절하지 않고 그 값만 버린다.
 * SDK 는 주소의 tk_cid 를 200자까지 그대로 보내고 첫 유입으로 브라우저에 저장까지 하므로,
 * 거절하면 손댄 주소 하나로 그 브라우저의 방문이 계속 400 으로 사라진다
 */
const clickIdSchema = z.string().transform((value) => {
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_CLICK_ID_LENGTH ? trimmed : undefined;
});

const attributionSchema = z.object({
  source: shortText(200).optional(),
  medium: shortText(200).optional(),
  campaign: shortText(200).optional(),
  content: shortText(200).optional(),
  term: shortText(200).optional(),
  clickId: clickIdSchema.optional(),
});

const touchSchema = z.object({
  attribution: attributionSchema,
  referrerHost: shortText(253).optional(),
  landingPath: z.string().max(2048),
  at: epochMs,
});

const propValue = z.union([z.string().max(200), z.number().finite(), z.boolean()]);

const eventBase = {
  eventId: z.uuid(),
  occurredAt: epochMs,
  path: z.string().max(2048),
};

const eventSchema = z.discriminatedUnion('type', [
  z.object({...eventBase, type: z.literal('page_view'), title: shortText(300).optional()}),
  z.object({
    ...eventBase,
    type: z.literal('event'),
    name: shortText(100).min(1),
    props: z
      .record(z.string().max(50), propValue)
      .refine((props) => Object.keys(props).length <= 20, '속성은 20개까지')
      .optional(),
  }),
  z.object({
    ...eventBase,
    type: z.literal('engagement'),
    engagementMs: z.number().int().nonnegative(),
    scrollDepth: z.number().int().min(0).max(100),
  }),
  z.object({...eventBase, type: z.literal('identify')}),
]);

export const payloadSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  sdkVersion: shortText(20),
  apiKey: shortText(100).min(1),
  uid: z.uuid(),
  idPersistent: z.boolean(),
  isNewVisitor: z.boolean(),
  accountId: shortText(128).min(1).optional(),
  session: z.object({
    id: z.uuid(),
    startedAt: epochMs,
    isNew: z.boolean(),
    touch: touchSchema,
  }),
  firstTouch: touchSchema.optional(),
  inApp: z.enum(['kakaotalk', 'instagram', 'facebook', 'naver', 'line', 'daum']).nullable(),
  language: shortText(35),
  screen: shortText(20),
  events: z.array(eventSchema).min(1).max(50),
});

export type CollectPayload = z.infer<typeof payloadSchema>;
export type CollectEvent = CollectPayload['events'][number];
export type TouchPoint = z.infer<typeof touchSchema>;

/** 주소에서 경로 + UTM·tk_cid 만 남긴다. 토큰·이메일 같은 다른 쿼리는 버린다 */
const KEPT_QUERY = /^(utm_(source|medium|campaign|content|term)|tk_cid)$/;
export function sanitizePath(raw: string): string {
  const value = raw.trim();
  if (!value.startsWith('/')) return '/';
  let url: URL;
  try {
    url = new URL(value, 'http://path.invalid');
  } catch {
    return '/';
  }
  const kept = new URLSearchParams();
  url.searchParams.forEach((v, k) => {
    if (KEPT_QUERY.test(k)) kept.append(k, v.slice(0, 200));
  });
  const query = kept.toString();
  return (query ? `${url.pathname}?${query}` : url.pathname).slice(0, 512);
}

/**
 * 요청이 사이트에 등록한 도메인에서 왔는가. 하위 도메인은 점 경계에서만 허용한다
 * (www.example.com 허용, evil-example.com 거부). 도메인을 등록하지 않은 사이트는 받지 않는다
 */
export function originAllowed(origin: string | null, domain: string | null): boolean {
  if (!origin || !domain) return false;
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  const allowed = domain.trim().toLowerCase();
  if (!allowed) return false;
  return host === allowed || host.endsWith(`.${allowed}`);
}

/** Origin 이 없으면 Referer 의 출처로 대신한다 */
export function requestOrigin(headers: Headers): string | null {
  const origin = headers.get('origin');
  if (origin && origin !== 'null') return origin;
  const referer = headers.get('referer');
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/** 기기 시계가 크게 틀린 시각은 서버 시각으로 */
export function normalizeTime(ms: number, now: Date): Date {
  const nowMs = now.getTime();
  if (ms > nowMs + MAX_FUTURE_MS || ms < nowMs - MAX_PAST_MS) return now;
  return new Date(ms);
}

/** identify 계정 ID 에 이메일·전화번호를 넣지 못하게 한다 (계약상 금지) */
export function isSafeAccountId(accountId: string): boolean {
  return !accountId.includes('@') && !/^\+?[\d\s-]{9,}$/.test(accountId);
}
