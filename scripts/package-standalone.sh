#!/usr/bin/env bash
# 운영 배포 묶음 만들기: `next build`(output: standalone) 결과에 standalone 이 자동으로 안 담는 것을 채워 tar 로 묶는다.
#  - public/        → /sdk.js 등 정적 파일 (빠지면 사이트 설치가 전부 깨진다)
#  - .next/static/  → 화면 JS·CSS
#  - drizzle/       → 서버 시작 때 적용할 마이그레이션 SQL
# 결과: dist/tracker.tgz (안의 서버 진입점은 묶음 맨 위의 server.js)
set -euo pipefail

app_dir="$(cd "$(dirname "$0")/.." && pwd)"
standalone="$app_dir/.next/standalone"
target="$standalone"

if [ ! -f "$target/server.js" ]; then
  echo "standalone 빌드가 없습니다. 먼저 pnpm build" >&2
  exit 1
fi

rm -rf "$target/public" "$target/.next/static" "$target/drizzle"
cp -R "$app_dir/public" "$target/public"
mkdir -p "$target/.next"
cp -R "$app_dir/.next/static" "$target/.next/static"
cp -R "$app_dir/drizzle" "$target/drizzle"

# 로컬 개발 비밀값·PGlite 데이터가 섞여 들어가지 않게 확인
if [ -n "$(find "$standalone" -name '.env*' -not -name '.env.example')" ]; then
  echo "standalone 안에 .env 파일이 있습니다. 배포를 멈춥니다." >&2
  exit 1
fi
rm -rf "$target/.data"

mkdir -p "$app_dir/dist"
tar -czf "$app_dir/dist/tracker.tgz" -C "$standalone" .
echo "묶음: $app_dir/dist/tracker.tgz ($(du -h "$app_dir/dist/tracker.tgz" | cut -f1))"
