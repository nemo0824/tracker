import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';

import {PROTOCOL_VERSION} from '../rules';

/**
 * /sdk.js 로 내려주는 복사본이 서버와 맞는지. `pnpm sdk:sync` 가 머리말에 버전·커밋·프로토콜을 적는다.
 * 손으로 덮어써서 머리말이 없거나, 서버 검증과 다른 프로토콜의 SDK 가 들어오면 여기서 깨진다
 */
const bundle = readFileSync(resolve(__dirname, '../../../../public/sdk.js'), 'utf8');
const header = bundle.split('\n', 1)[0] ?? '';
const match = header.match(
  /^\/\*! tracker-sdk-nemo (\d+\.\d+\.\d+) \(([0-9a-f]{7,}|unknown)(-dirty)?\) protocol (\d+) /
);

describe('public/sdk.js', () => {
  it('sdk:sync 가 붙인 머리말이 있다', () => {
    expect(match, `머리말: ${header.slice(0, 120)}`).not.toBeNull();
  });

  it('프로토콜이 서버 수집 검증과 같다', () => {
    expect(Number(match?.[4])).toBe(PROTOCOL_VERSION);
  });

  it('머리말의 버전이 실제 코드에 들어 있다 (머리말만 바꾼 게 아님)', () => {
    expect(bundle).toContain(`"${match?.[1]}"`);
  });

  it('커밋 안 한 SDK 로 만든 복사본이 아니다', () => {
    expect(match?.[3]).toBeUndefined();
  });
});
