/**
 * 정기 리포트용 Slack 앱 설정(manifest). 설정 화면의 연결 안내가 복사 버튼으로 내준다.
 *
 * 26.12.18 실제 연결에서 걸린 오류 두 개를 피한 형태다.
 * - 권한 칸 이름은 `bot` (복수형 `bots` 면 "invalid additional property")
 * - bot 권한을 쓰려면 `features.bot_user` 가 있어야 한다 ("oauth requires bot_user")
 * 권한은 채널에 글 올리기(`incoming-webhook`) 하나뿐 — 메시지 읽기 등은 없다
 */
export const SLACK_REPORT_MANIFEST = `display_information:
  name: Tracker 리포트
features:
  bot_user:
    display_name: Tracker 리포트
    always_online: false
oauth_config:
  scopes:
    bot:
      - incoming-webhook
`;

export const SLACK_APPS_URL = 'https://api.slack.com/apps';
