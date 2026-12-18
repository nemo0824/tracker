import type {NextConfig} from 'next';

// 이 저장소 루트(앱 폴더 자체). 위쪽 폴더의 lockfile 을 루트로 잘못 잡지 않게 명시한다
const repoRoot = __dirname;

const nextConfig: NextConfig = {
  // 디자인시스템 패키지를 소스(.ts/.tsx) 그대로 소비하므로 Next가 직접 트랜스파일한다
  transpilePackages: ['@nemo0824/tokens', '@nemo0824/ui', '@nemo0824/hooks'],
  // 서버 한 대(VM)에 node server.js 로 올릴 수 있게 필요한 파일만 모은다
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  // PGlite 는 WASM·데이터 파일을 직접 읽으므로 번들하지 않고 node_modules 그대로 쓴다
  serverExternalPackages: ['@electric-sql/pglite'],
  // 루트를 명시해 "다중 lockfile" 경고와 잘못된 루트 추론을 막는다
  turbopack: {
    root: repoRoot,
  },
  // 공유 화면: 주소에 든 토큰이 목적지 사이트로 Referer 에 실려 새지 않게, 검색엔진에도 안 걸리게
  async headers() {
    return [
      {
        source: '/share/:token*',
        headers: [
          {key: 'Referrer-Policy', value: 'no-referrer'},
          {key: 'X-Robots-Tag', value: 'noindex, nofollow'},
          {key: 'Cache-Control', value: 'no-store'},
        ],
      },
    ];
  },
};

export default nextConfig;
