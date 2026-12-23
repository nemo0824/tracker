import {describe, expect, it} from 'vitest';

import {kstDate} from '@/lib/kst';

import {
  CODE_PATTERN,
  clientIp,
  countryFromHeaders,
  generateCode,
  isUniqueClick,
  UNIQUE_CLICK_WINDOW_MS,
  visitorHash,
} from '../clickRules';
import {
  buildDestination,
  normalizeDestination,
  normalizeDomain,
  toCampaignSlug,
} from '../destination';
import {createRateLimiter} from '../rateLimit';
import {detectBrowser, detectDevice, detectInApp, detectOs, isBot} from '../userAgent';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const KAKAO_INAPP = `${IPHONE_SAFARI} KAKAOTALK 10.8.0`;
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CHROME_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('isBot', () => {
  it('카톡 미리보기·페이스북 수집기·검색봇은 봇', () => {
    expect(
      isBot('Mozilla/5.0 (compatible; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/)', 'GET')
    ).toBe(true);
    expect(isBot('facebookexternalhit/1.1', 'GET')).toBe(true);
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)', 'GET')).toBe(true);
    expect(isBot('Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)', 'GET')).toBe(true);
  });

  it('HEAD 요청과 빈 UA 는 봇', () => {
    expect(isBot(IPHONE_SAFARI, 'HEAD')).toBe(true);
    expect(isBot('  ', 'GET')).toBe(true);
  });

  it('사람 브라우저와 카톡·다음 인앱 브라우저는 봇이 아니다', () => {
    expect(isBot(IPHONE_SAFARI, 'GET')).toBe(false);
    expect(isBot(KAKAO_INAPP, 'GET')).toBe(false);
    expect(isBot(`${IPHONE_SAFARI} DaumApps/8.0`, 'GET')).toBe(false);
  });
});

describe('기기·인앱 판별', () => {
  it('아이폰은 mobile, 데스크톱 UA 를 쓰는 아이패드는 tablet, 맥 크롬은 desktop', () => {
    expect(detectDevice(IPHONE_SAFARI)).toBe('mobile');
    expect(detectDevice(IPAD_DESKTOP_UA)).toBe('tablet');
    expect(detectDevice(CHROME_DESKTOP)).toBe('desktop');
  });

  it('카톡 인앱을 구분한다', () => {
    expect(detectInApp(KAKAO_INAPP)).toBe('kakaotalk');
    expect(detectInApp(IPHONE_SAFARI)).toBeNull();
  });
});

describe('고유 클릭 10분 경계', () => {
  const base = new Date('2026-12-17T03:00:00Z');
  it('처음 누르면 고유', () => {
    expect(isUniqueClick(null, base)).toBe(true);
  });
  it('9분 59초 뒤 재클릭은 고유 아님, 정확히 10분도 고유 아님', () => {
    expect(isUniqueClick(base, new Date(base.getTime() + UNIQUE_CLICK_WINDOW_MS - 1000))).toBe(
      false
    );
    expect(isUniqueClick(base, new Date(base.getTime() + UNIQUE_CLICK_WINDOW_MS))).toBe(false);
  });
  it('10분 1초 뒤는 고유', () => {
    expect(isUniqueClick(base, new Date(base.getTime() + UNIQUE_CLICK_WINDOW_MS + 1000))).toBe(
      true
    );
  });
});

describe('방문자 해시·한국 날짜', () => {
  it('UTC 14:59 는 한국 23:59(같은 날), UTC 15:00 은 한국 다음 날', () => {
    expect(kstDate(new Date('2026-12-17T14:59:00Z'))).toBe('2026-12-17');
    expect(kstDate(new Date('2026-12-17T15:00:00Z'))).toBe('2026-12-18');
  });

  it('같은 날 같은 기기는 같은 값, 날이 바뀌면 다른 값, IP 원문은 들어가지 않는다', () => {
    const input = {salt: 's', ip: '203.0.113.7', userAgent: IPHONE_SAFARI};
    const a = visitorHash({...input, now: new Date('2026-12-17T01:00:00Z')});
    const b = visitorHash({...input, now: new Date('2026-12-17T02:00:00Z')});
    const c = visitorHash({...input, now: new Date('2026-12-18T01:00:00Z')});
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toContain('203.0.113.7');
  });
});

describe('목적지', () => {
  it('http·https 만 받고 javascript:·상대 주소·계정 정보가 든 주소는 거부', () => {
    expect(normalizeDestination(' https://example.com/landing ')).toBe(
      'https://example.com/landing'
    );
    expect(normalizeDestination('javascript:alert(1)')).toBeNull();
    expect(normalizeDestination('/relative')).toBeNull();
    expect(normalizeDestination('ftp://example.com')).toBeNull();
    expect(normalizeDestination('https://user:pw@example.com')).toBeNull();
  });

  it('기존 쿼리·해시는 지키고 UTM·tk_cid 는 덮어쓴다', () => {
    const url = buildDestination(
      'https://example.com/p?ref=a&utm_source=old#top',
      {source: 'instagram', medium: 'social', campaign: 'ep1', content: null},
      'click-1'
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('ref')).toBe('a');
    expect(parsed.searchParams.get('utm_source')).toBe('instagram');
    expect(parsed.searchParams.get('utm_campaign')).toBe('ep1');
    expect(parsed.searchParams.has('utm_content')).toBe(false);
    expect(parsed.searchParams.get('tk_cid')).toBe('click-1');
    expect(parsed.hash).toBe('#top');
  });

  it('캠페인 슬러그는 한글을 살리고 기호를 _ 로', () => {
    expect(toCampaignSlug('  1편: 출석 체크!! ')).toBe('1편_출석_체크');
    expect(toCampaignSlug('!!!')).toBe('campaign');
  });

  it('도메인은 호스트만 남긴다', () => {
    expect(normalizeDomain('https://www.Example.com/abc')).toBe('www.example.com');
    expect(normalizeDomain('example.co.kr')).toBe('example.co.kr');
    expect(normalizeDomain('not a domain')).toBeNull();
  });
});

describe('짧은 링크 코드', () => {
  it('base62 7자', () => {
    for (let i = 0; i < 50; i++) expect(generateCode()).toMatch(CODE_PATTERN);
  });
  it('난수 함수를 바꿔 끼울 수 있다', () => {
    expect(generateCode(() => 0)).toBe('0000000');
  });
});

describe('요청 정보', () => {
  it('x-forwarded-for 첫 값을 IP 로 쓴다', () => {
    expect(clientIp(new Headers({'x-forwarded-for': '203.0.113.7, 10.0.0.1'}))).toBe('203.0.113.7');
    expect(clientIp(new Headers({'x-real-ip': '198.51.100.2'}))).toBe('198.51.100.2');
    expect(clientIp(new Headers())).toBe('');
  });
  it('국가 헤더는 두 글자만 받는다', () => {
    expect(countryFromHeaders(new Headers({'cf-ipcountry': 'kr'}))).toBe('KR');
    expect(countryFromHeaders(new Headers({'cf-ipcountry': 'XX1'}))).toBeNull();
  });
});

describe('요청 횟수 제한', () => {
  it('창 안에서 한도를 넘으면 막고, 창이 지나면 다시 연다', () => {
    const limiter = createRateLimiter({limit: 2, windowMs: 1000});
    expect(limiter.take('ip', 0)).toBe(true);
    expect(limiter.take('ip', 10)).toBe(true);
    expect(limiter.take('ip', 20)).toBe(false);
    expect(limiter.take('other', 20)).toBe(true);
    expect(limiter.take('ip', 1001)).toBe(true);
  });
});

describe('detectOs · detectBrowser', () => {
  const ANDROID_SAMSUNG =
    'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';
  const IOS_CHROME =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
  const WIN_EDGE =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
  const WIN_WHALE =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Whale/4.29.282.14 Safari/537.36';

  it('OS: 아이패드(맥 UA)도 iOS', () => {
    expect(detectOs(IPHONE_SAFARI)).toBe('ios');
    expect(detectOs(IPAD_DESKTOP_UA)).toBe('ios');
    expect(detectOs(CHROME_DESKTOP)).toBe('macos');
    expect(detectOs(ANDROID_SAMSUNG)).toBe('android');
    expect(detectOs(WIN_EDGE)).toBe('windows');
  });

  it('브라우저: 크롬 표식이 같이 있는 웨일·엣지·삼성을 먼저, 인앱은 따로', () => {
    expect(detectBrowser(ANDROID_SAMSUNG)).toBe('samsung');
    expect(detectBrowser(WIN_EDGE)).toBe('edge');
    expect(detectBrowser(WIN_WHALE)).toBe('whale');
    expect(detectBrowser(IOS_CHROME)).toBe('chrome');
    expect(detectBrowser(IPHONE_SAFARI)).toBe('safari');
    expect(detectBrowser(KAKAO_INAPP)).toBe('in-app');
  });
});
