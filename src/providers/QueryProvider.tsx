'use client';

import {useState} from 'react';

import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {ReactQueryDevtools} from '@tanstack/react-query-devtools';

import type {ReactNode} from 'react';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5, // 5분
        retry: 1,
      },
    },
  });
}

interface QueryProviderProps {
  children: ReactNode;
}

/**
 * 서버 상태(TanStack Query) Provider. 클라이언트를 모듈 전역이 아니라 useState 로 만든다 —
 * Next 처럼 서버에서도 렌더링하면 전역 클라이언트는 서로 다른 사용자의 요청이 같은 캐시를 쓰게 된다.
 * Vite(브라우저 전용)에서는 전역과 똑같이 동작한다
 */
export function QueryProvider({children}: QueryProviderProps) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
