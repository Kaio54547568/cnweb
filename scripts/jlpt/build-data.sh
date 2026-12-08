#!/bin/sh
# Tạo dữ liệu "Đề thi JLPT các năm" (N2) vào apps/web/public/jlpt/ bằng Docker (không cần cài Python 3.10, pymupdf, ffmpeg).
# Dùng: pnpm jlpt:data            # tải + tạo tất cả đề
#       pnpm jlpt:data 2026-07    # chỉ một/vài đề
# File tải về nằm ở .local/jlpt-work/, dữ liệu web ở apps/web/public/jlpt/ — cả hai đã gitignore, KHÔNG commit (tài liệu có bản quyền).
set -eu
cd "$(dirname "$0")/../.."

DOCKER=$(command -v docker || true)
[ -z "$DOCKER" ] && [ -x /Applications/Docker.app/Contents/Resources/bin/docker ] && DOCKER=/Applications/Docker.app/Contents/Resources/bin/docker
if [ -z "$DOCKER" ]; then
  echo "Cần Docker (Docker Desktop). Hoặc tự chạy scripts/jlpt/n2build.py với Python ≥ 3.10 — xem docs/guides/jlpt-past-papers.md" >&2
  exit 1
fi

"$DOCKER" run --rm -v "$PWD":/repo -w /repo -e DEBIAN_FRONTEND=noninteractive python:3.12-slim sh -c '
  set -e
  apt-get update -qq && apt-get install -y -qq curl ffmpeg > /dev/null 2>&1
  pip install -q --root-user-action=ignore pymupdf pillow
  python3 scripts/jlpt/n2build.py fetch "$@"
  python3 scripts/jlpt/n2build.py build --web "$@"
' sh "$@"
