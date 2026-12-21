#!/usr/bin/env bash
# DB 백업 (tracker-backup.service 가 postgres 사용자로 매일 부른다).
#  1) pg_dump 사용자 지정 형식(-Fc, 압축)으로 /var/backups/tracker 에 저장, 7일 지난 것은 지운다
#  2) BACKUP_REMOTE 가 있으면 rclone 으로 서버 밖에 복사하고, 서버 밖에서 30일 지난 것은 지운다.
#     성공하면 .remote-ok 표시를 갱신한다 → health-check.sh 가 이 표시가 오래되면 알린다
# 되살리기: pg_restore --clean --if-exists -d tracker <파일>
set -euo pipefail

dir=/var/backups/tracker
keep_days=7
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$dir/tracker-$stamp.dump"

umask 077
mkdir -p "$dir"
pg_dump -Fc -d tracker -f "$file.part"
mv "$file.part" "$file"
# 비어 있거나 깨진 백업이면 실패로 끝낸다 (목차를 읽을 수 있어야 함)
pg_restore --list "$file" >/dev/null
find "$dir" -name 'tracker-*.dump' -mtime +"$keep_days" -delete

remote_keep_days=30
if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$file" "$BACKUP_REMOTE/" --no-traverse
  rclone delete "$BACKUP_REMOTE/" --min-age "${remote_keep_days}d" --include 'tracker-*.dump'
  touch "$dir/.remote-ok"
  echo "백업 완료(서버 밖 복사 포함): $(basename "$file")"
else
  echo "경고: BACKUP_REMOTE 가 비어 있어 서버 안에만 보관합니다: $(basename "$file")" >&2
fi
