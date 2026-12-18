'use client';

/** 브라우저에서 쓰는 로그인 함수 (better-auth). 같은 출처의 /api/auth 로 요청한다 */
import {createAuthClient} from 'better-auth/react';

export const authClient = createAuthClient();
