/**
 * SDK 가 보내는 형식(sdkContract.ts — SDK 저장소 contract.ts 의 복사본)과 서버 수집 검증(rules.ts 의 zod)이 같은지.
 * 형식 비교는 타입으로 한다 → 어긋나면 `pnpm typecheck` 가 깨진다. 실행 테스트는 실제 값이 통과하는지 본다
 */
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';

import {payloadSchema, PROTOCOL_VERSION} from '../rules';
import * as sdk from '../sdkContract';

import type {CollectPayload as SdkPayload} from '../sdkContract';
import type {z} from 'zod';

type ServerPayload = z.input<typeof payloadSchema>;
type EventOf<P extends {events: Array<{type: string}>}, T> = Extract<
  P['events'][number],
  {type: T}
>;

/** 두 형식의 필드 이름이 완전히 같으면 true, 아니면 한쪽에만 있는 필드 이름 */
type SameKeys<A, B> = [Exclude<keyof A, keyof B> | Exclude<keyof B, keyof A>] extends [never]
  ? true
  : Exclude<keyof A, keyof B> | Exclude<keyof B, keyof A>;

// 1) SDK 가 보내는 값은 모두 서버가 받을 수 있는 타입이다 (필수 여부·값 종류·이벤트 종류·인앱 이름)
const acceptedByServer = (payload: SdkPayload): ServerPayload => payload;

// 2) 필드 이름이 같다. zod 는 모르는 필드를 조용히 버리므로, SDK 에만 추가된 필드는 1)로는 못 잡는다
const sameKeys: {
  payload: SameKeys<SdkPayload, ServerPayload>;
  session: SameKeys<SdkPayload['session'], ServerPayload['session']>;
  touch: SameKeys<SdkPayload['session']['touch'], ServerPayload['session']['touch']>;
  attribution: SameKeys<
    SdkPayload['session']['touch']['attribution'],
    ServerPayload['session']['touch']['attribution']
  >;
  pageView: SameKeys<EventOf<SdkPayload, 'page_view'>, EventOf<ServerPayload, 'page_view'>>;
  event: SameKeys<EventOf<SdkPayload, 'event'>, EventOf<ServerPayload, 'event'>>;
  engagement: SameKeys<EventOf<SdkPayload, 'engagement'>, EventOf<ServerPayload, 'engagement'>>;
  identify: SameKeys<EventOf<SdkPayload, 'identify'>, EventOf<ServerPayload, 'identify'>>;
} = {
  payload: true,
  session: true,
  touch: true,
  attribution: true,
  pageView: true,
  event: true,
  engagement: true,
  identify: true,
};

const base = {eventId: '11111111-1111-4111-8111-111111111111', occurredAt: 1, path: '/'};
const touch = {
  attribution: {
    source: 'youtube',
    medium: 'video',
    campaign: '1편',
    content: 'a',
    term: 'b',
    clickId: 'c',
  },
  referrerHost: 'www.youtube.com',
  landingPath: '/',
  at: 1,
};
/** 모든 필드를 채운 SDK 요청 */
const full: SdkPayload = {
  v: sdk.PROTOCOL_VERSION,
  sdkVersion: sdk.SDK_VERSION,
  apiKey: 'trk_test',
  uid: '22222222-2222-4222-8222-222222222222',
  idPersistent: true,
  isNewVisitor: true,
  accountId: 'account-1',
  session: {id: '33333333-3333-4333-8333-333333333333', startedAt: 1, isNew: true, touch},
  firstTouch: touch,
  inApp: 'kakaotalk',
  language: 'ko-KR',
  screen: '390x844',
  events: [
    {...base, type: 'page_view', title: '홈'},
    {...base, type: 'event', name: '문의', props: {plan: 'pro', count: 1, first: true}},
    {...base, type: 'engagement', engagementMs: 1000, scrollDepth: 50},
    {...base, type: 'identify'},
  ],
};

describe('SDK 계약', () => {
  it('프로토콜 번호가 서버와 같다', () => {
    expect(sdk.PROTOCOL_VERSION).toBe(PROTOCOL_VERSION);
  });

  it('모든 필드를 채운 요청이 버려지는 필드 없이 통과한다', () => {
    expect(payloadSchema.parse(acceptedByServer(full))).toEqual(full);
    expect(Object.values(sameKeys).every(Boolean)).toBe(true);
  });

  it('계약 복사본과 public/sdk.js 는 같은 SDK 커밋에서 왔다', () => {
    const origin = (file: string) =>
      readFileSync(resolve(__dirname, file), 'utf8')
        .split('\n', 1)[0]
        ?.match(/tracker-sdk-nemo \S+ \(\S+\) protocol \d+/)?.[0];
    expect(origin('../sdkContract.ts')).toBeDefined();
    expect(origin('../sdkContract.ts')).toBe(origin('../../../../public/sdk.js'));
  });
});
