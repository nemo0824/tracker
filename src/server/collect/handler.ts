/**
 * `POST /api/collect` 요청 처리. route.ts 는 이 함수만 부른다 (테스트에서 DB 를 바꿔 끼우기 위해 분리).
 *
 * 방어는 이것이 전부다 — API 키는 사이트 HTML 에 그대로 보이는 공개 값이라 비밀이 아니다:
 *   요청 횟수 제한 → 크기 제한 → 형식 검증 → 키의 주인이 승인 상태인가 → 요청이 등록 도메인에서 왔는가
 *
 * 응답은 SDK 가 기다리지 않지만(sendBeacon), 설치 확인 때 콘솔에서 이유를 볼 수 있게 상태 코드를 나눈다
 */
import {eq} from 'drizzle-orm';

import {sites, user} from '@/db/schema';

import {clientIp, countryFromHeaders} from '../redirect/clickRules';
import {createRateLimiter} from '../redirect/rateLimit';
import {isBot} from '../redirect/userAgent';

import {MAX_BODY_BYTES, originAllowed, payloadSchema, requestOrigin} from './rules';
import {storeCollect} from './store';

import type {RateLimiter} from '../redirect/rateLimit';
import type {Db} from '@/db';

/** IP당 분당 240회 (페이지 하나에 전송이 여러 번 생긴다) */
const defaultLimiter = createRateLimiter({limit: 240, windowMs: 60_000});

/**
 * 쿠키를 쓰지 않으므로(SDK credentials: omit) 어느 출처에든 응답을 읽게 해도 안전하다.
 * 실제로 받을지는 아래 도메인 검사가 정한다
 */
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
} as const;

function reply(status: number, message?: string): Response {
  return new Response(message ?? null, {
    status,
    headers: message
      ? {...CORS_HEADERS, 'Content-Type': 'text/plain; charset=utf-8'}
      : CORS_HEADERS,
  });
}

export async function handleCollect(
  db: Db,
  request: Request,
  options: {now?: Date; limiter?: RateLimiter} = {}
): Promise<Response> {
  const ip = clientIp(request.headers);
  if (!(options.limiter ?? defaultLimiter).take(ip || 'unknown')) {
    return reply(429, '요청이 너무 많습니다.');
  }

  // 사람이 아닌 접속(미리보기·크롤러)은 저장하지 않고 조용히 끝낸다
  const userAgent = request.headers.get('user-agent') ?? '';
  if (isBot(userAgent, request.method)) return reply(204);

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return reply(413, '요청이 너무 큽니다.');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return reply(413, '요청이 너무 큽니다.');
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return reply(400, '형식이 맞지 않습니다.');
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) return reply(400, '형식이 맞지 않습니다.');
  const payload = parsed.data;

  // 없는 키와 정지·대기 회원의 키는 같은 답을 준다 (어느 쪽인지 알려 주지 않는다)
  const [site] = await db
    .select({id: sites.id, domain: sites.domain, ownerStatus: user.status})
    .from(sites)
    .innerJoin(user, eq(sites.ownerId, user.id))
    .where(eq(sites.apiKey, payload.apiKey))
    .limit(1);
  if (!site || site.ownerStatus !== 'active') return reply(403, 'API 키를 확인하세요.');

  if (!originAllowed(requestOrigin(request.headers), site.domain)) {
    return reply(403, '등록한 도메인에서 온 요청이 아닙니다. 설정에서 도메인을 확인하세요.');
  }

  await storeCollect(db, payload, {
    siteId: site.id,
    userAgent,
    country: countryFromHeaders(request.headers),
    now: options.now ?? new Date(),
  });
  return reply(204);
}
