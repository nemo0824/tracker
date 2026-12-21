#!/usr/bin/env bash
# 장애 확인 (tracker-health.timer 가 5분마다 부른다).
#   1) 앱·DB : GET /api/health 가 200 인가 (연결 안 됨 = 앱 꺼짐, 503 = DB 실패)
#   2) 디스크: / 사용률이 DISK_ALERT_PERCENT(기본 90)% 미만인가
#   3) 백업  : 가장 최근 백업 파일이 BACKUP_MAX_AGE_HOURS(기본 26)시간 안인가
#   4) 서버 밖 백업: BACKUP_REMOTE 가 설정돼 있으면, 마지막으로 밖에 복사한 표시(.remote-ok)가 같은 기준 안인가
# 상태가 "바뀔 때만" 알린다: 새로 실패한 항목 → 장애 알림, 실패였다가 돌아온 항목 → 복구 알림.
# 같은 장애가 계속돼도 5분마다 울리지 않는다. 알림이 실패하면 상태를 저장하지 않아 다음 회차에 다시 보낸다.
#
# 알림 채널 (/etc/tracker/alert.env, 둘 중 하나 또는 둘 다):
#   ALERT_SLACK_WEBHOOK_URL
#   ALERT_TELEGRAM_BOT_TOKEN + ALERT_TELEGRAM_CHAT_ID
# 비밀값이 든 주소는 명령줄(ps 로 보임)이 아니라 표준입력 설정으로 curl 에 넘긴다.
set -euo pipefail

health_url="${HEALTH_URL:-http://127.0.0.1:${PORT:-3000}/api/health}"
backup_dir="${BACKUP_DIR:-/var/backups/tracker}"
state_dir="${STATE_DIR:-/var/lib/tracker-health}"
disk_path="${DISK_PATH:-/}"
disk_limit="${DISK_ALERT_PERCENT:-90}"
backup_hours="${BACKUP_MAX_AGE_HOURS:-26}"
telegram_api="${ALERT_TELEGRAM_API:-https://api.telegram.org}"
name="${ALERT_NAME:-$(hostname)}"

mkdir -p "$state_dir"
state_file="$state_dir/failing"
since_file="$state_dir/since"
[ -f "$since_file" ] || date +%s >"$since_file"
touch "$state_file"

# ── 검사: 실패한 것만 "키<TAB>설명" 으로 모은다 ─────────────────────────────
current="$(mktemp)"
trap 'rm -f "$current" "$current.next"' EXIT

code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$health_url" || true)"
case "$code" in
  200) ;;
  000) printf 'app\t앱이 응답하지 않습니다 (tracker.service 확인)\n' >>"$current" ;;
  503) printf 'db\tDB 에 연결하지 못합니다 (postgresql 확인)\n' >>"$current" ;;
  *) printf 'app\t상태 확인이 %s 를 돌려줬습니다\n' "$code" >>"$current" ;;
esac

used="$(df -P "$disk_path" | awk 'NR==2 {gsub("%", "", $5); print $5}')"
if [ "${used:-0}" -ge "$disk_limit" ]; then
  printf 'disk\t디스크 %s%% 사용 (기준 %s%%)\n' "$used" "$disk_limit" >>"$current"
fi

now="$(date +%s)"
newest=0
if [ -d "$backup_dir" ]; then
  while IFS= read -r file; do
    mtime="$(stat -c %Y "$file" 2>/dev/null || stat -f %m "$file")"
    [ "$mtime" -gt "$newest" ] && newest="$mtime"
  done < <(find "$backup_dir" -maxdepth 1 -name 'tracker-*.dump' -type f)
fi
max_age=$((backup_hours * 3600))
if [ "$newest" -eq 0 ]; then
  # 설치 직후엔 아직 백업이 없을 수 있다: 이 검사를 처음 돌린 뒤 기준 시간이 지나도 없을 때만 장애
  if [ $((now - $(cat "$since_file"))) -ge "$max_age" ]; then
    printf 'backup\t백업 파일이 하나도 없습니다 (tracker-backup.service 확인)\n' >>"$current"
  fi
elif [ $((now - newest)) -ge "$max_age" ]; then
  printf 'backup\t마지막 백업이 %s시간 전입니다 (기준 %s시간)\n' $(((now - newest) / 3600)) "$backup_hours" >>"$current"
fi

# 서버 밖 복사는 backup.sh 가 성공할 때마다 .remote-ok 를 갱신한다. 복사만 실패하면 서버 안 파일은 멀쩡해 위 검사로는 모른다
if [ -n "${BACKUP_REMOTE:-}" ]; then
  remote_ok=0
  marker="$backup_dir/.remote-ok"
  [ -f "$marker" ] && remote_ok="$(stat -c %Y "$marker" 2>/dev/null || stat -f %m "$marker")"
  if [ "$remote_ok" -eq 0 ]; then
    if [ $((now - $(cat "$since_file"))) -ge "$max_age" ]; then
      printf 'offsite\t서버 밖 백업이 한 번도 성공하지 않았습니다 (rclone 설정·tracker-backup 로그 확인)\n' >>"$current"
    fi
  elif [ $((now - remote_ok)) -ge "$max_age" ]; then
    printf 'offsite\t서버 밖 백업이 %s시간 전이 마지막입니다 (rclone 설정·tracker-backup 로그 확인)\n' $(((now - remote_ok) / 3600)) >>"$current"
  fi
fi

sort -o "$current" "$current"

# ── 바뀐 것만 골라 알림 문장 만들기 ─────────────────────────────────────────
keys() { cut -f1 "$1" | sort -u; }
new_keys="$(comm -13 <(keys "$state_file") <(keys "$current"))"
fixed_keys="$(comm -23 <(keys "$state_file") <(keys "$current"))"

if [ -z "$new_keys" ] && [ -z "$fixed_keys" ]; then
  exit 0
fi

message="[tracker · $name]"
for key in $new_keys; do
  message+=$'\n'"🚨 장애: $(awk -F'\t' -v k="$key" '$1 == k {print $2; exit}' "$current")"
done
for key in $fixed_keys; do
  message+=$'\n'"✅ 복구: $(awk -F'\t' -v k="$key" '$1 == k {print $2; exit}' "$state_file")"
done
echo "$message"

# ── 보내기 ───────────────────────────────────────────────────────────────────
# JSON 문자열로 감싸기 (python·jq 없이): 역슬래시 → 따옴표 → 탭·줄바꿈 순서로 바꾸고 CR 은 버린다
json_string() {
  local s
  s="$(cat)"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\t'/\\t}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/}"
  printf '"%s"' "$s"
}
text_json="$(printf '%s' "$message" | json_string)"

# curl 설정 파일 문법의 따옴표 안에 넣을 값 (역슬래시·따옴표만 막으면 된다)
quote() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

send() {
  local url="$1" body="$2"
  printf 'url = "%s"\nheader = "Content-Type: application/json"\n' "$(quote "$url")" |
    curl -fsS -o /dev/null --max-time 15 -X POST --data-binary "$body" -K -
}

channels=0
failed=0
if [ -n "${ALERT_SLACK_WEBHOOK_URL:-}" ]; then
  channels=$((channels + 1))
  send "$ALERT_SLACK_WEBHOOK_URL" "{\"text\":$text_json}" || { failed=1; echo "Slack 알림 실패" >&2; }
fi
if [ -n "${ALERT_TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${ALERT_TELEGRAM_CHAT_ID:-}" ]; then
  channels=$((channels + 1))
  chat_json="$(printf '%s' "$ALERT_TELEGRAM_CHAT_ID" | json_string)"
  send "$telegram_api/bot$ALERT_TELEGRAM_BOT_TOKEN/sendMessage" \
    "{\"chat_id\":$chat_json,\"text\":$text_json}" || { failed=1; echo "텔레그램 알림 실패" >&2; }
fi

if [ "$channels" -eq 0 ]; then
  echo "경고: 알림 채널이 없어 기록만 남깁니다 (/etc/tracker/alert.env)" >&2
elif [ "$failed" -eq 1 ]; then
  # 상태를 저장하지 않는다 → 다음 회차에 같은 알림을 다시 시도
  exit 1
fi

cp "$current" "$current.next" && mv "$current.next" "$state_file"
