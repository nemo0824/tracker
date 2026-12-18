/** `/r/코드` 요청 처리. route.ts 는 이 함수만 부른다 (테스트에서 DB 를 바꿔 끼우기 위해 분리) */
import {clientIp, countryFromHeaders} from './clickRules';
import {createRateLimiter} from './rateLimit';
import {recordClick} from './recordClick';

import type {Db} from '@/db';

/** IP당 분당 60회. 넘으면 기록하지 않고 429 */
const limiter = createRateLimiter({limit: 60, windowMs: 60_000});

const NO_STORE = {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer-when-downgrade'};

export async function handleRedirect(
  db: Db,
  request: Request,
  code: string,
  options: {salt: string; now?: Date; limiter?: ReturnType<typeof createRateLimiter>}
): Promise<Response> {
  const ip = clientIp(request.headers);
  if (!(options.limiter ?? limiter).take(ip || 'unknown')) {
    return new Response('요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.', {
      status: 429,
      headers: {...NO_STORE, 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8'},
    });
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

  if (!result) {
    return new Response('없는 링크입니다.', {
      status: 404,
      headers: {...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8'},
    });
  }
  return new Response(null, {status: 302, headers: {...NO_STORE, Location: result.location}});
}
