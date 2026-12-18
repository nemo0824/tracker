#!/usr/bin/env bash
# 운영 서버(/etc/tracker/tracker.env)에 구글 로그인 키·슈퍼어드민 계정을 넣고 tracker 를 재시작한다.
#   scripts/set-prod-secrets.sh <ssh 대상(user@host)>
#   SSH_KEY=<개인 키 경로> 를 주면 그 키로 접속한다.
# 값은 화면에 보이지 않게 입력받고(read -s), 명령줄 인자가 아니라 SSH 표준 입력으로만 보낸다
# (ps·셸 기록·로그에 남지 않게). 끝나면 "채워짐/비어 있음" 과 상태 확인 결과만 출력한다.
set -euo pipefail

target="${1:?사용법: set-prod-secrets.sh <user@host>}"
ssh_opts=(-o BatchMode=yes -o ConnectTimeout=10)
[ -n "${SSH_KEY:-}" ] && ssh_opts+=(-i "$SSH_KEY")

ask() { # ask <변수명> <안내> <숨김 여부 1|0>
  local value=""
  if [ "$3" = 1 ]; then read -r -s -p "$2: " value; echo; else read -r -p "$2: " value; fi
  printf -v "$1" '%s' "$value"
}

secrets_file="${SECRETS_FILE:-}"
if [ -n "$secrets_file" ]; then
  # 파일 모드: 편집기로 채운 KEY=값 파일에서 읽는다 (붙여 넣기가 안 보이는 입력 칸이 불편할 때)
  [ -f "$secrets_file" ] || { echo "파일이 없습니다: $secrets_file" >&2; exit 1; }
  get() { sed -n "s/^$1=//p" "$secrets_file" | tail -1 | tr -d '\r'; }
  google_id="$(get GOOGLE_CLIENT_ID)"
  google_secret="$(get GOOGLE_CLIENT_SECRET)"
  admin_id="$(get SUPER_ADMIN_ID)"
  admin_pw="$(get SUPER_ADMIN_PASSWORD)"
  admin_pw2="$admin_pw"
else
  echo "빈 칸으로 엔터를 치면 그 항목은 바꾸지 않습니다."
  ask google_id "GOOGLE_CLIENT_ID (…apps.googleusercontent.com)" 1
  ask google_secret "GOOGLE_CLIENT_SECRET" 1
  ask admin_id "SUPER_ADMIN_ID (관리자 로그인 아이디, 메일 아님)" 0
  ask admin_pw "SUPER_ADMIN_PASSWORD (16자 이상)" 1
  admin_pw2=""
fi
if [ -n "$admin_pw" ]; then
  [ -n "$secrets_file" ] || ask admin_pw2 "SUPER_ADMIN_PASSWORD 한 번 더" 1
  [ "$admin_pw" = "$admin_pw2" ] || { echo "비밀번호가 서로 다릅니다. 처음부터 다시 실행하세요." >&2; exit 1; }
  [ "${#admin_pw}" -ge 16 ] || { echo "비밀번호는 16자 이상으로 해 주세요." >&2; exit 1; }
fi
# systemd EnvironmentFile 은 따옴표·역슬래시·공백·$ 를 특별하게 해석한다 → 값이 바뀌어 로그인이 안 되는 일을 막는다
for v in "$google_id" "$google_secret" "$admin_id" "$admin_pw"; do
  # 한글 입력 상태로 치면 ㅜ·ㅁ 같은 자모가 섞인다 → 영문 자판으로 바꾸라고 알려 준다
  if printf '%s' "$v" | LC_ALL=C grep -q '[^ -~]'; then
    echo "영문이 아닌 글자(한글 자모 등)가 섞였습니다. 키보드를 영문으로 바꾸고 처음부터 다시 실행하세요." >&2
    exit 1
  fi
  if [[ "$v" =~ [[:space:]\"\'\\\$\`] ]]; then
    echo "값에 공백·따옴표·역슬래시·\$·백틱은 쓸 수 없습니다 (서버 설정 파일이 다르게 읽음). 영문·숫자·-_.@#%+= 등으로 다시 실행하세요." >&2
    exit 1
  fi
done
if [ -n "$google_id" ] && [[ "$google_id" != *.apps.googleusercontent.com ]]; then
  echo "GOOGLE_CLIENT_ID 는 .apps.googleusercontent.com 으로 끝나야 합니다. 클라이언트 ID 칸을 복사했는지 확인하세요." >&2
  exit 1
fi

# 줄마다 "키<TAB>값" 으로 보낸다. 값에 줄바꿈은 없다고 가정(구글 키·비밀번호)
payload=""
add() { [ -n "$2" ] && payload+="$1"$'\t'"$2"$'\n' || true; }
add GOOGLE_CLIENT_ID "$google_id"
add GOOGLE_CLIENT_SECRET "$google_secret"
add SUPER_ADMIN_ID "$admin_id"
add SUPER_ADMIN_PASSWORD "$admin_pw"
unset google_id google_secret admin_id admin_pw admin_pw2
[ -n "$payload" ] || { echo "바꿀 값이 없습니다."; exit 0; }

printf '%s' "$payload" | ssh "${ssh_opts[@]}" "$target" 'sudo python3 -c "
import os, sys
path = \"/etc/tracker/tracker.env\"
updates = dict(line.split(\"\t\", 1) for line in sys.stdin.read().splitlines() if \"\t\" in line)
lines = open(path).read().splitlines()
seen = set()
for i, line in enumerate(lines):
    key = line.split(\"=\", 1)[0]
    if key in updates:
        lines[i] = key + \"=\" + updates[key]
        seen.add(key)
for key in updates.keys() - seen:
    lines.append(key + \"=\" + updates[key])
st = os.stat(path)
tmp = path + \".tmp\"
with open(tmp, \"w\") as f:
    f.write(\"\n\".join(lines) + \"\n\")
os.chown(tmp, st.st_uid, st.st_gid)
os.chmod(tmp, st.st_mode)
os.replace(tmp, path)
for key in (\"GOOGLE_CLIENT_ID\", \"GOOGLE_CLIENT_SECRET\", \"SUPER_ADMIN_ID\", \"SUPER_ADMIN_PASSWORD\"):
    value = next((l.split(\"=\", 1)[1] for l in lines if l.startswith(key + \"=\")), \"\")
    print(key + \": \" + (\"채워짐\" if value else \"비어 있음\"))
" && sudo systemctl restart tracker && for _ in $(seq 1 30); do curl -fs -o /dev/null http://127.0.0.1:3000/api/health && echo "재시작 후 상태 확인: 200" && exit 0; sleep 1; done; echo "재시작 후 30초 안에 응답이 없습니다: sudo journalctl -u tracker -n 40" >&2; exit 1'

# 파일 모드였으면 서버에 들어간 뒤 맥의 입력 파일을 덮어써서 지운다 (비밀값이 맥에 남지 않게)
if [ -n "$secrets_file" ]; then
  rm -P "$secrets_file" && echo "입력 파일을 지웠습니다: $secrets_file"
fi
