/** `/r/코드` 요청 처리. route.ts 는 이 함수만 부른다 (테스트에서 DB 를 바꿔 끼우기 위해 분리) */
import {clientIp, countryFromHeaders} from './clickRules';
import {createRateLimiter, type RateLimiter} from './rateLimit';
import {recordClick, resolveLinkLocation} from './recordClick';

import type {Db} from '@/db';

/**
 * 요청 제한 두 단계 (IP당 분당).
 *  - 60회 넘음: 손님은 그대로 이동시키고 클릭만 기록하지 않는다.
 *    회사 와이파이·통신사망·카톡 인앱처럼 여러 사람이 IP 하나를 같이 쓰면 금방 넘기 때문
 *  - 600회 넘음: 공격 수준이라 DB 를 읽지 않고 429 (1GB VM 보호)
 */
const recordLimiter = createRateLimiter({limit: 60, windowMs: 60_000});
const hardLimiter = createRateLimiter({limit: 600, windowMs: 60_000});

const NO_STORE = {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer-when-downgrade'};

export async function handleRedirect(
  db: Db,
  request: Request,
  code: string,
  options: {salt: string; now?: Date; limiter?: RateLimiter; hardLimiter?: RateLimiter}
): Promise<Response> {
  const ip = clientIp(request.headers);
  const key = ip || 'unknown';
  if (!(options.hardLimiter ?? hardLimiter).take(key)) {
    return new Response('요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', {
      status: 429,
      headers: {...NO_STORE, 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8'},
    });
  }

  if (!(options.limiter ?? recordLimiter).take(key)) {
    const location = await resolveLinkLocation(db, code);
    return location ? redirect(location) : notFound();
  }

  const result = await recordClick(db, {
    code,
    userAgent: request.headers.get('user-agent') ?? '',
    method: request.method,
    ip,
    country: countryFromHeaders(request.headers),
    now: options.now ?? new Date(),
    salt: options.salt,
  });

  return result ? redirect(result.location) : notFound();
}

function redirect(location: string): Response {
  return new Response(null, {status: 302, headers: {...NO_STORE, Location: location}});
}

function notFound(): Response {
  return new Response('없는 링크입니다.', {
    status: 404,
    headers: {...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8'},
  });
}
