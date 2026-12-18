#!/usr/bin/env bash
# 배포: 묶음(tracker.tgz)을 VM 에 올려 새 릴리스로 바꾸고, 안 뜨면 이전 릴리스로 되돌린다.
#   deploy/deploy.sh <ssh 대상(user@host)> [묶음 경로]
#   SSH_KEY=<개인 키 경로> 를 주면 그 키로, SSH_CONFIG=<ssh 설정 파일> 을 주면 그 설정으로 접속한다.
# 묶음은 Linux x86 에서 만든 것만 받는다 (맥에서 만든 묶음엔 맥 전용 바이너리가 들어간다 → CI 에서 빌드).
set -euo pipefail

target="${1:?사용법: deploy.sh <user@host> [tracker.tgz]}"
here="$(cd "$(dirname "$0")" && pwd)"
bundle="${2:-$here/../dist/tracker.tgz}"
ssh_opts=(-o BatchMode=yes -o ConnectTimeout=10)
[ -n "${SSH_KEY:-}" ] && ssh_opts+=(-i "$SSH_KEY")
[ -n "${SSH_CONFIG:-}" ] && ssh_opts+=(-F "$SSH_CONFIG")   # 포트·키 등을 ssh 설정 파일로 줄 때

[ -f "$bundle" ] || { echo "묶음이 없습니다: $bundle (scripts/package-standalone.sh)" >&2; exit 1; }
if grep -qE 'darwin|win32' < <(tar -tzf "$bundle"); then
  echo "맥/윈도 전용 바이너리가 든 묶음입니다. Linux x86 (CI) 에서 빌드한 묶음만 배포합니다." >&2
  exit 1
fi

release="$(date -u +%Y%m%d%H%M%S)"
echo "== 올리기 ($release)"
ssh "${ssh_opts[@]}" "$target" 'rm -rf /tmp/tracker-upload && mkdir -p /tmp/tracker-upload'
scp "${ssh_opts[@]}" -q "$bundle" "$target:/tmp/tracker-upload/tracker.tgz"
scp "${ssh_opts[@]}" -q -r "$here" "$target:/tmp/tracker-upload/deploy"

echo "== 바꾸기 · 확인"
ssh "${ssh_opts[@]}" "$target" "sudo bash -s -- $release" <<'REMOTE'
set -euo pipefail
release="$1"
root=/opt/tracker
up=/tmp/tracker-upload

# 배포 스크립트·유닛도 함께 갱신 (설정 파일 *.env 는 건드리지 않음)
install -d -m 0755 "$root/deploy"
cp -R "$up/deploy/." "$root/deploy/"
chmod 0755 "$root"/deploy/*.sh
for unit_file in "$root"/deploy/systemd/tracker*.service "$root"/deploy/systemd/tracker*.timer; do
  install -m 0644 "$unit_file" "/etc/systemd/system/$(basename "$unit_file")"
done
systemctl daemon-reload
# 새로 생긴 타이머도 켠다 (이미 켜져 있으면 그대로)
for timer_file in "$root"/deploy/systemd/tracker*.timer; do
  systemctl enable --now "$(basename "$timer_file")" >/dev/null
done

dir="$root/releases/$release"
mkdir -p "$dir"
tar -xzf "$up/tracker.tgz" -C "$dir"
chown -R root:root "$dir"   # 앱은 읽기만 한다
# 첫 배포면 되돌릴 곳이 없다 (readlink -f 는 없는 경로도 그대로 돌려주므로 링크인지 먼저 본다)
previous=""
[ -L "$root/current" ] && previous="$(readlink -f "$root/current")"
ln -sfn "$dir" "$root/current"
systemctl restart tracker

healthy() {
  for _ in $(seq 1 30); do
    # 앱만이 아니라 DB 연결까지 되는지 (/api/health 는 select 1 을 해 본다)
    curl -fs -o /dev/null http://127.0.0.1:3000/api/health && return 0
    sleep 1
  done
  return 1
}
if ! healthy; then
  echo "새 릴리스가 30초 안에 응답하지 않습니다. 로그:" >&2
  journalctl -u tracker -n 40 --no-pager >&2 || true
  if [ -n "$previous" ] && [ -d "$previous" ]; then
    ln -sfn "$previous" "$root/current" && systemctl restart tracker
    if healthy; then
      echo "이전 릴리스로 되돌렸습니다(응답 확인): $(basename "$previous")" >&2
      rm -rf "$dir"   # 실패한 릴리스는 지운다 (남겨 두면 "최근 3개"에서 좋은 릴리스를 밀어낸다)
    else
      echo "이전 릴리스로 되돌렸지만 응답이 없습니다. 바로 확인하세요: journalctl -u tracker" >&2
    fi
  else
    echo "첫 배포라 되돌릴 릴리스가 없습니다. 로그를 보고 고친 뒤 다시 배포하세요." >&2
  fi
  exit 1
fi

# 최근 3개만 남긴다 (되돌리기용).
# 수정 시각(-t)으로 고르면 안 된다: tar 가 폴더 시각을 빌드 때 시각으로 되돌려 지금 릴리스가 지워진 적이 있다.
# 릴리스 이름(UTC 시각 숫자)으로 정렬하고, 지금 쓰는 릴리스는 어떤 경우에도 남긴다.
live="$(readlink -f "$root/current")"
for old in $(find "$root/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r | tail -n +4); do
  [ "$root/releases/$old" = "$live" ] && continue
  rm -rf "${root:?}/releases/$old"
done
rm -rf "$up"
echo "배포 완료: $release"
REMOTE
