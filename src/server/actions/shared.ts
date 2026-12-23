/** 서버 액션이 같이 쓰는 것. 'use server' 파일은 비동기 함수만 내보낼 수 있어 따로 둔다 */
import {z} from 'zod';

import {normalizeDestination} from '../redirect/destination';

export type ActionResult<T = undefined> =
  (T extends undefined ? {ok: true} : {ok: true; data: T}) | {ok: false; error: string};

export const destinationSchema = z.string().transform((value, ctx) => {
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

export const firstError = (error: z.ZodError) =>
  error.issues[0]?.message ?? '입력값을 확인해 주세요.';
