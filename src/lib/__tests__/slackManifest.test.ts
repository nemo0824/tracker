import {describe, expect, it} from 'vitest';

import {SLACK_REPORT_MANIFEST} from '../slackManifest';

/** 26.12.18 실제 연결 때 Slack 이 거절한 두 가지가 다시 들어오지 않게 */
describe('Slack 리포트 앱 설정', () => {
  it('권한 칸은 단수형 bot (bots 면 invalid additional property)', () => {
    expect(SLACK_REPORT_MANIFEST).toMatch(/^ {4}bot:$/m);
    expect(SLACK_REPORT_MANIFEST).not.toMatch(/bots:/);
  });

  it('bot 권한을 쓰므로 features.bot_user 가 있다 (없으면 oauth requires bot_user)', () => {
    expect(SLACK_REPORT_MANIFEST).toMatch(/^features:\n {2}bot_user:\n {4}display_name: .+$/m);
  });

  it('권한은 채널에 글 올리기 하나뿐', () => {
    const scopes = SLACK_REPORT_MANIFEST.split('\n').filter((line) => line.trim().startsWith('- '));
    expect(scopes).toEqual(['      - incoming-webhook']);
  });

  it('YAML 은 탭 없이 2칸 들여쓰기', () => {
    expect(SLACK_REPORT_MANIFEST).not.toContain('\t');
    for (const line of SLACK_REPORT_MANIFEST.split('\n')) {
      expect((line.match(/^ */)?.[0].length ?? 0) % 2).toBe(0);
    }
  });
});
