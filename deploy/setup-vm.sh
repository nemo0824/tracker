#!/usr/bin/env bash
# VM 처음 준비 (한 번만, 다시 돌려도 이미 된 것은 건너뛴다). Ubuntu 22.04 x86, root 로 실행.
#   sudo /opt/tracker/deploy/setup-vm.sh <도메인>
# 하는 일: 스왑 2GB · Node 22 · Postgres · Caddy · rclone 설치, tracker 사용자·폴더,
#          DB·비밀 키 무작위 생성(/etc/tracker/*.env), systemd 등록, 방화벽 80·443 열기.
# 비밀값은 화면에 찍지 않는다. 구글 키·관리자 아이디/비밀번호는 끝나고 사람이 직접 넣는다.
set -euo pipefail

domain="${1:-}"
if [ "$(id -u)" -ne 0 ]; then echo "root 로 실행하세요 (sudo)" >&2; exit 1; fi
if ! [[ "$domain" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]]; then
  echo "사용법: setup-vm.sh <도메인>  (예: t.example.com)" >&2; exit 1
fi
here="$(cd "$(dirname "$0")" && pwd)"
cd /   # su postgres 가 남의 홈 폴더에서 시작하지 않게
export DEBIAN_FRONTEND=noninteractive

step() { printf '\n== %s\n' "$1"; }
rand() { openssl rand -hex "$1"; }

step "스왑 2GB (메모리 1GB VM 안전장치)"
if [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  sysctl -q vm.swappiness=10 && echo 'vm.swappiness=10' >/etc/sysctl.d/90-tracker-swap.conf
fi

step "패키지 저장소 (Node 22 · Caddy) — 서명 키를 받아 저장소별로 고정"
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg debian-keyring debian-archive-keyring apt-transport-https >/dev/null
install -d -m 0755 /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/nodesource.gpg ]; then
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" >/etc/apt/sources.list.d/nodesource.list
fi
if [ ! -f /etc/apt/keyrings/caddy-stable.gpg ]; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /etc/apt/keyrings/caddy-stable.gpg
  echo "deb [signed-by=/etc/apt/keyrings/caddy-stable.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" >/etc/apt/sources.list.d/caddy-stable.list
fi
apt-get update -qq
apt-get install -y -qq nodejs postgresql caddy rclone iptables-persistent >/dev/null
node --version

step "사용자·폴더"
id tracker >/dev/null 2>&1 || useradd --system --home /opt/tracker --shell /usr/sbin/nologin tracker
install -d -m 0755 -o root -g root /opt/tracker /opt/tracker/releases
install -d -m 0750 -o root -g tracker /etc/tracker
install -d -m 0700 -o postgres -g postgres /var/backups/tracker
install -d -m 0755 -o caddy -g caddy /var/log/caddy
# 타이머가 부르는 스크립트 자리 (어디서 실행했든 /opt/tracker/deploy 로 모은다)
if [ "$here" != /opt/tracker/deploy ]; then
  install -d -m 0755 /opt/tracker/deploy
  cp -R "$here/." /opt/tracker/deploy/
fi
chmod 0755 /opt/tracker/deploy/*.sh

step "Postgres (메모리 줄인 설정 · 127.0.0.1 만)"
pg_conf_dir="$(find /etc/postgresql -maxdepth 2 -name main -type d | sort | tail -1)"
install -D -m 0644 "$here/postgresql-tracker.conf" "$pg_conf_dir/conf.d/tracker.conf"
systemctl restart postgresql

step "비밀값 파일 (/etc/tracker/*.env) — 이미 있으면 건드리지 않는다"
if [ ! -f /etc/tracker/tracker.env ]; then
  db_password="$(rand 24)"
  if [ "$(su postgres -c "psql -tAc \"select 1 from pg_roles where rolname='tracker'\"")" != 1 ]; then
    su postgres -c "psql -q -c \"create role tracker login password '$db_password'\""
  else
    su postgres -c "psql -q -c \"alter role tracker password '$db_password'\""
  fi
  [ "$(su postgres -c "psql -tAc \"select 1 from pg_database where datname='tracker'\"")" = 1 ] ||
    su postgres -c "createdb -O tracker tracker"
  sed -e "s#__DOMAIN__#$domain#g" -e "s#__DB_PASSWORD__#$db_password#" "$here/tracker.env.example" |
    awk -v a="$(rand 32)" -v b="$(rand 16)" -v c="$(rand 24)" '
      /^BETTER_AUTH_SECRET=/ {print "BETTER_AUTH_SECRET=" a; next}
      /^CLICK_HASH_SALT=/    {print "CLICK_HASH_SALT=" b; next}
      /^CRON_SECRET=/        {print "CRON_SECRET=" c; next}
      {print}' >/etc/tracker/tracker.env
  chown root:tracker /etc/tracker/tracker.env && chmod 640 /etc/tracker/tracker.env
  echo "tracker.env 를 만들었습니다 (비밀값은 화면에 찍지 않음)"
fi
[ -f /etc/tracker/caddy.env ] || { sed "s#__DOMAIN__#$domain#" "$here/caddy.env.example" >/etc/tracker/caddy.env; chmod 644 /etc/tracker/caddy.env; }
[ -f /etc/tracker/backup.env ] || { cp "$here/backup.env.example" /etc/tracker/backup.env; chown root:postgres /etc/tracker/backup.env; chmod 640 /etc/tracker/backup.env; }
[ -f /etc/tracker/alert.env ] || install -m 0600 "$here/alert.env.example" /etc/tracker/alert.env

step "Caddy · systemd 등록"
install -m 0644 "$here/Caddyfile" /etc/caddy/Caddyfile
install -D -m 0644 "$here/systemd/caddy-tracker.conf" /etc/systemd/system/caddy.service.d/tracker.conf
# deploy/systemd 의 tracker* 유닛 전부 (새 타이머를 넣어도 목록을 고칠 필요 없게)
for unit_file in "$here"/systemd/tracker*.service "$here"/systemd/tracker*.timer; do
  install -m 0644 "$unit_file" "/etc/systemd/system/$(basename "$unit_file")"
done
systemctl daemon-reload
for timer_file in "$here"/systemd/tracker*.timer; do
  systemctl enable --now "$(basename "$timer_file")"
done
systemctl enable tracker.service
systemctl enable caddy && systemctl restart caddy

step "방화벽: 80·443 열기 (오라클 우분투 이미지는 기본 iptables 가 막는다)"
# 앱 → Postgres(127.0.0.1) 같은 서버 안 통신은 항상 허용 (오라클 이미지엔 보통 있지만 없으면 DB 연결이 막힌다)
iptables -C INPUT -i lo -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -i lo -j ACCEPT
for port in 80 443; do
  rule=(-p tcp --dport "$port" -m state --state NEW -j ACCEPT)
  iptables -C INPUT "${rule[@]}" 2>/dev/null && continue
  # 마지막의 "전부 거절(REJECT)" 줄보다 앞에 넣어야 효과가 있다. 없으면 끝에 붙인다
  reject_line="$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" {print $1; exit}')"
  if [ -n "$reject_line" ]; then
    iptables -I INPUT "$reject_line" "${rule[@]}"
  else
    iptables -A INPUT "${rule[@]}"
  fi
done
netfilter-persistent save >/dev/null

cat <<MSG

준비 끝. 남은 사람 작업:
  1) 오라클 콘솔 → VCN → 보안 목록에 TCP 80·443 수신 허용 (위 iptables 와 별개)
  2) DNS: $domain 의 A 레코드를 이 VM 공인 IP 로
  3) sudo -e /etc/tracker/tracker.env 로 GOOGLE_CLIENT_ID/SECRET · SUPER_ADMIN_ID/PASSWORD 채우기
  4) (선택) rclone config 로 백업 대상 만들고 /etc/tracker/backup.env 의 BACKUP_REMOTE 채우기
  5) sudo -e /etc/tracker/alert.env 에 관리자 장애 알림 채널(Slack 웹훅 또는 텔레그램) 채우기
  6) 로컬/CI 에서 deploy.sh 로 첫 배포
MSG
