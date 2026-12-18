#!/usr/bin/env bash
# 예약 작업 호출 (systemd 타이머가 부른다): run-cron.sh <작업>
#   weekly-report  정기 리포트 (매일 09:00 KST, 사이트별 주기는 앱이 판단)
#   retention      보관 기간 지난 기록 지우기 (매일 04:30 KST, 백업 뒤)
# 키는 명령줄 인자(ps 로 남에게 보임)가 아니라 표준입력 설정으로 curl 에 넘긴다.
set -euo pipefail
job="${1:?사용법: run-cron.sh <weekly-report|retention>}"
case "$job" in
  weekly-report | retention) ;;
  *) echo "모르는 작업: $job" >&2; exit 1 ;;
esac
: "${CRON_SECRET:?CRON_SECRET 이 없습니다}"
port="${PORT:-3000}"
# 지우기는 처음 한 번 오래 걸릴 수 있어 넉넉히
printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" |
  curl -fsS --max-time 900 -X POST -K - "http://127.0.0.1:${port}/api/cron/${job}"
echo
