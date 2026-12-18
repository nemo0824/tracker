import {AppProviders} from '@nemo0824/ui';
import {JetBrains_Mono} from 'next/font/google';
import localFont from 'next/font/local';

import {APP_NAME} from '@/app-config';
import {QueryProvider, StoreHydration} from '@/providers';

import './globals.css';

import type {Metadata} from 'next';

/**
 * 본문 폰트: Pretendard Variable(로컬, SIL OFL).
 * CSS 변수 이름 --font-pretendard 는 @nemo0824/tokens 의 theme.css 가 --font-sans 로 참조한다
 */
const pretendard = localFont({
  src: '../fonts/PretendardVariable.woff2',
  variable: '--font-pretendard',
  weight: '45 920',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  // --font-mono 로 지으면 theme.css 의 --font-mono 와 이름이 겹쳐 자기 참조가 된다
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'Next.js 16 + Tailwind v4 + shadcn/ui 템플릿',
};

/**
 * 루트 레이아웃은 폰트·프로바이더만 담당한다. 서버 상태(TanStack Query) → 테마·툴팁·토스트(AppProviders) 순으로 감싼다.
 * 마케팅용 Header/Footer 는 루트 페이지(page.tsx)가, 어드민 골격은 (app)/layout.tsx 가 그린다
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className={`${pretendard.variable} ${jetbrainsMono.variable}`}>
        <QueryProvider>
          <AppProviders>{children}</AppProviders>
          <StoreHydration />
        </QueryProvider>
      </body>
    </html>
  );
}
