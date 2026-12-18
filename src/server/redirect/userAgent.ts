/**
 * User-Agent 로 봇·기기·인앱 브라우저를 판별한다.
 * 판정은 서버에서 한다 (SDK 는 UA 를 보내지 않고 서버가 요청 헤더로 본다)
 */

/** 링크 미리보기·검색 수집기 등 사람이 아닌 접속. 기록은 남기고 집계에서만 뺀다 */
const BOT_PATTERN =
  /kakaotalk-scrap|facebookexternalhit|facebookcatalog|meta-externalagent|slackbot|twitterbot|discordbot|telegrambot|whatsapp|linkedinbot|pinterest|yeti|daumoa|googlebot|bingbot|applebot|bot\b|bot\/|crawler|spider|preview|headless|curl\/|wget\/|python-requests|axios\//i;

/** HEAD 요청(링크 확인용)이나 UA 가 비어 있으면 봇으로 본다 */
export function isBot(userAgent: string, method: string): boolean {
  if (method.toUpperCase() === 'HEAD') return true;
  if (!userAgent.trim()) return true;
  return BOT_PATTERN.test(userAgent);
}

export type Device = 'mobile' | 'tablet' | 'desktop';

/** 아이패드는 데스크톱 사파리 UA 를 쓰므로 Macintosh + Mobile 표식으로 판별한다 */
export function detectDevice(userAgent: string): Device {
  if (/iPad|Tablet|PlayBook|Silk/i.test(userAgent)) return 'tablet';
  if (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) return 'tablet';
  if (/Macintosh/i.test(userAgent) && /Mobile\//i.test(userAgent)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

export type InAppBrowser = 'kakaotalk' | 'instagram' | 'facebook' | 'naver' | 'line' | 'daum';

/** tracker-sdk src/core/inApp.ts 와 같은 규칙. 인스타 UA 에 페이스북 표식이 같이 있어 인스타를 먼저 본다 */
const IN_APP_RULES: ReadonlyArray<readonly [RegExp, InAppBrowser]> = [
  [/KAKAOTALK/i, 'kakaotalk'],
  [/Instagram/i, 'instagram'],
  [/FBAN|FBAV|FB_IAB/i, 'facebook'],
  [/NAVER\(inapp/i, 'naver'],
  [/\bLine\//i, 'line'],
  [/DaumApps/i, 'daum'],
];

export function detectInApp(userAgent: string): InAppBrowser | null {
  for (const [pattern, app] of IN_APP_RULES) {
    if (pattern.test(userAgent)) return app;
  }
  return null;
}

export type Os = 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'other';

/** 아이패드 사파리는 맥 UA 를 쓰므로 Macintosh + Mobile 표식이면 iOS 로 본다 */
export function detectOs(userAgent: string): Os {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Macintosh/i.test(userAgent) && /Mobile\//i.test(userAgent)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'macos';
  if (/Linux|CrOS/i.test(userAgent)) return 'linux';
  return 'other';
}

export type Browser =
  'in-app' | 'samsung' | 'edge' | 'whale' | 'chrome' | 'firefox' | 'safari' | 'other';

/**
 * 순서가 중요하다: 웨일·엣지·삼성 인터넷 UA 에도 Chrome 이, 크롬 UA 에도 Safari 가 들어 있다.
 * iOS 크롬(CriOS)·파이어폭스(FxiOS)는 엔진이 사파리여도 사용자가 고른 브라우저로 센다
 */
export function detectBrowser(userAgent: string): Browser {
  if (detectInApp(userAgent)) return 'in-app';
  if (/SamsungBrowser/i.test(userAgent)) return 'samsung';
  if (/Edg(e|A|iOS)?\//i.test(userAgent)) return 'edge';
  if (/Whale\//i.test(userAgent)) return 'whale';
  if (/Chrome\/|CriOS\//i.test(userAgent)) return 'chrome';
  if (/Firefox\/|FxiOS\//i.test(userAgent)) return 'firefox';
  if (/Safari\//i.test(userAgent)) return 'safari';
  return 'other';
}
