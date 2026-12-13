# cnweb — Học tiếng Nhật qua video

Website cho người Việt học tiếng Nhật qua video YouTube: phụ đề Nhật–Việt đồng bộ, furigana, tra từ, lưu câu/từ vào Sổ tay. Biên tập viên dùng CMS để nhập, duyệt và xuất bản phụ đề. Lấy cảm hứng từ Akaiwa.

- Tổng quan sản phẩm, phạm vi MVP, mô hình dữ liệu: [docs/product/overview.md](docs/product/overview.md)
- Quy ước làm việc (cho người và cho công cụ AI): [AGENTS.md](AGENTS.md)
- Hướng dẫn đóng góp: [CONTRIBUTING.md](CONTRIBUTING.md)
- Tích hợp FE/BE: [docs/guides/ban-giao-backend-frontend-mvp.md](docs/guides/ban-giao-backend-frontend-mvp.md), [kiến trúc](docs/architecture/backend-architecture.md), [database](docs/architecture/database.md)

## Cấu trúc

| Thư mục | Vai trò |
| --- | --- |
| [apps/api](apps/api/README.md) | NestJS REST API, PostgreSQL/Prisma và worker BullMQ + SudachiPy (API và worker cùng codebase) |
| [apps/web](apps/web/README.md) | Next.js: giao diện Kaio ở `/` (Trang chủ, Kho, Xem tập, Sổ tay, Ôn tập, Luyện thi JLPT, Tiến độ) + trang nối API thật (`/catalog`, `/account`, `/learning`, `/editorial`), Auth.js, BFF |
| [apps/transcript](apps/transcript/README.md) | Dịch vụ Python tạo transcript song ngữ (ASR, furigana, người nói, dịch bằng Claude), worker BullMQ — từ repo transcript-video |
| [apps/extension](apps/extension/README.md) | Extension Chrome MV3: phụ đề song ngữ trên YouTube, tra từ, dịch khi bôi đen |
| `packages/` | `shared`, `ui`, `config` dùng chung (chưa có nội dung) |
| [infra](infra/README.md) | docker-compose cho PostgreSQL và Redis |
| `docs/` | product, architecture, adr, guides |
| `scripts/` | `jlpt/n2build.py`: sinh dữ liệu đề JLPT các năm ([hướng dẫn](docs/guides/jlpt-past-papers.md)) |
| `prototypes/` | Mã thử nghiệm cũ, chỉ tham khảo |

Flashcard SRS, luyện thi JLPT và bảng tiến độ được port từ repo HackKanji; dịch vụ transcript và extension từ repo transcript-video. Xem [ADR 0003](docs/adr/0003-gop-hackkanji-va-transcript-video.md).

## Chạy local

Nếu máy Windows đã có môi trường phát triển riêng `cnweb_local`, chạy `pnpm local` từ thư mục gốc. Xem [điều kiện, nguồn dữ liệu và cách dừng](scripts/README.md#chạy-bản-local-trên-windows).

Yêu cầu: Node.js ≥ 22, pnpm, Docker. Dùng Windows: xem [lưu ý cho Windows](docs/guides/getting-started.md#người-dùng-windows) (PowerShell, WSL 2, `python` thay cho `python3`).

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d --wait
```

Sau đó làm theo [README của API](apps/api/README.md#chạy-cục-bộ) (migration, API, worker) và [README của web](apps/web/README.md#chạy-cục-bộ) (Google OAuth, `pnpm --filter @cnweb/web dev`), rồi mở http://localhost:3000.

Đề thi JLPT các năm (tùy chọn, cần Docker): `pnpm jlpt:data` tạo dữ liệu đề vào `apps/web/public/jlpt/` (không có trong Git vì có bản quyền) — [hướng dẫn](docs/guides/jlpt-past-papers.md).

Dịch vụ transcript (tùy chọn, cần Python ≥ 3.10): `pnpm --filter @cnweb/transcript setup:py` rồi `pnpm --filter @cnweb/transcript serve`, mở http://localhost:8000. Chi tiết ở [README](apps/transcript/README.md).

## Kiểm tra

GitHub Actions build API và web, kiểm tra migration trên PostgreSQL tạm và chạy smoke test API → Redis → worker khi push hoặc mở pull request: [ci.yml](.github/workflows/ci.yml).
