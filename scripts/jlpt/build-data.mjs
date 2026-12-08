#!/usr/bin/env node
// Tạo dữ liệu "Đề thi JLPT các năm" (N2) vào apps/web/public/jlpt/ bằng Docker — chạy được trên Windows, macOS và Linux
// (không cần cài Python 3.10, pymupdf, ffmpeg).
//   pnpm jlpt:data            # tải + tạo tất cả đề
//   pnpm jlpt:data 2026-07    # chỉ một/vài đề
// File tải về nằm ở .local/jlpt-work/, dữ liệu web ở apps/web/public/jlpt/ — cả hai đã gitignore, KHÔNG commit (có bản quyền).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const tags = process.argv.slice(2).filter((tag) => /^\d{4}-\d{2}$/.test(tag));
if (tags.length !== process.argv.length - 2) {
  console.error("Mã đề có dạng YYYY-MM, ví dụ: pnpm jlpt:data 2026-07");
  process.exit(1);
}

const candidates = ["docker", "/Applications/Docker.app/Contents/Resources/bin/docker"];
const docker = candidates.find((bin) => (bin === "docker" || existsSync(bin)) && spawnSync(bin, ["--version"]).status === 0);
if (!docker) {
  console.error("Cần Docker Desktop đang chạy. Hoặc tự chạy scripts/jlpt/n2build.py với Python ≥ 3.10 — xem docs/guides/jlpt-past-papers.md");
  process.exit(1);
}

const inner = [
  "set -e",
  "apt-get update -qq && apt-get install -y -qq curl ffmpeg > /dev/null 2>&1",
  "pip install -q --root-user-action=ignore pymupdf pillow",
  `python3 scripts/jlpt/n2build.py fetch ${tags.join(" ")}`,
  `python3 scripts/jlpt/n2build.py build --web ${tags.join(" ")}`,
].join("\n");

const result = spawnSync(
  docker,
  ["run", "--rm", "-v", `${repo}:/repo`, "-w", "/repo", "-e", "DEBIAN_FRONTEND=noninteractive", "python:3.12-slim", "sh", "-c", inner],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
