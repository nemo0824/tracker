// tracker-sdk-nemo 2.0.0 (f9a9e1f) protocol 2 — SDK 저장소 src/contract.ts 의 복사본. 직접 고치지 말 것. 갱신: pnpm sdk:sync (README 「SDK 갱신」)
/**
 * SDK ↔ 수집 서버(`POST /api/collect`) 사이의 약속.
 * 서버는 이 타입을 그대로 검증 스키마(zod)로 옮긴다. 바꿀 때는 PROTOCOL_VERSION 을 올린다.
 *
 * 전송 규칙
 * - 본문은 JSON 문자열, Content-Type 은 text/plain (사전 요청(preflight)이 생기지 않는 형식)
 * - API 키는 헤더가 아니라 본문에 담는다 (sendBeacon 은 헤더를 붙일 수 없다)
 * - 기기·OS·브라우저·국가는 보내지 않는다. 서버가 User-Agent 와 IP 로 판정한다
 * - 같은 eventId 가 두 번 오면 서버는 한 번만 저장한다
 */

export const PROTOCOL_VERSION = 2;
export const SDK_VERSION = '2.0.0';

/** 유입 정보: UTM 5종 + 우리 짧은 링크가 붙여 주는 클릭 ID(tk_cid) */
export interface Attribution {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  clickId?: string;
}

/** 어디서 들어왔는지 한 번의 기록 (첫 유입·방문별 유입에 쓴다) */
export interface TouchPoint {
  attribution: Attribution;
  /** 이전 페이지의 호스트. 같은 사이트 안 이동이면 비운다 */
  referrerHost?: string;
  /** 들어온 페이지 경로 (sanitizePath 를 거친 값) */
  landingPath: string;
  /** 기록 시각 (epoch ms) */
  at: number;
}

export type InAppBrowser = 'kakaotalk' | 'instagram' | 'facebook' | 'naver' | 'line' | 'daum';

export type EventProps = Record<string, string | number | boolean>;

interface EventBase {
  /** 서버 중복 제거용 UUID */
  eventId: string;
  /** 발생 시각 (epoch ms, UTC) */
  occurredAt: number;
  /** 경로 + UTM·tk_cid 만 남긴 쿼리 */
  path: string;
}

export interface PageViewEvent extends EventBase {
  type: 'page_view';
  title?: string;
}

export interface CustomEvent extends EventBase {
  type: 'event';
  name: string;
  props?: EventProps;
}

/** 페이지를 떠나거나 탭이 숨겨질 때, 그 페이지에서 화면이 보였던 시간과 스크롤 깊이 */
export interface EngagementEvent extends EventBase {
  type: 'engagement';
  engagementMs: number;
  /** 0~100 (%) */
  scrollDepth: number;
}

/** tracker.identify(accountId) 를 부른 순간. 이 방문자(uid)와 계정을 묶는다 */
export interface IdentifyEvent extends EventBase {
  type: 'identify';
}

export type CollectEvent = PageViewEvent | CustomEvent | EngagementEvent | IdentifyEvent;

export interface CollectPayload {
  v: typeof PROTOCOL_VERSION;
  sdkVersion: string;
  apiKey: string;
  /** 브라우저당 고유 ID (localStorage tk_uid). 저장이 막히면 이번 페이지 동안만 쓰는 임시 ID */
  uid: string;
  /**
   * uid 가 브라우저에 저장됐으면 true.
   * false 면 저장이 막힌 브라우저라 페이지를 열 때마다 uid 가 바뀐다 → 서버는 신규 방문자로 세지 않는다
   */
  idPersistent: boolean;
  /**
   * tk_uid 를 이 페이지 로드에서 처음 만들었고, 그 뒤 첫 요청이면 true.
   * 다른 도메인에서 링크로 uid 를 넘겨받은 경우는 false (같은 사람)
   */
  isNewVisitor: boolean;
  /**
   * identify 로 묶은 계정 ID (가입한 테스트 계정 등). 이메일·전화번호는 넣지 않는다.
   * 사이트가 원하면 해시한 값을 넣는다
   */
  accountId?: string;
  session: {
    /**
     * 다른 도메인에서 링크(tk_sid)로 넘겨받은 방문이면 같은 id 가 온다.
     * 서버는 이미 있는 방문의 시작 시각·유입을 덮어쓰지 않는다
     */
    id: string;
    startedAt: number;
    /** 이 요청이 새 방문(세션)의 첫 요청이면 true */
    isNew: boolean;
    /** 이번 방문의 유입 (마지막 유입) */
    touch: TouchPoint;
  };
  /** 이 방문자의 첫 유입. 새 방문의 첫 요청에만 담는다 */
  firstTouch?: TouchPoint;
  inApp: InAppBrowser | null;
  /** navigator.language 원문 (예: ko-KR) */
  language: string;
  /** 화면 해상도 (예: 390x844) */
  screen: string;
  events: CollectEvent[];
}
