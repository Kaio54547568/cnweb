# Bắt đầu

## Yêu cầu

- Node.js ≥ 22
- pnpm (`corepack enable` hoặc `npm i -g pnpm`)
- Docker (cho PostgreSQL, Redis)

## Cài đặt

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d --wait
```

Các lệnh `pnpm …` và `docker compose …` giống nhau trên Windows, macOS và Linux. Lệnh khác nhau giữa hệ điều hành được ghi theo cặp như bảng dưới.

### Người dùng Windows

- Dùng **PowerShell** (Windows Terminal) hoặc Git Bash. Lệnh trong khối `bash`/`sh` là cho macOS/Linux/Git Bash; khối `powershell` là cho Windows.
- Cài Node.js ≥ 22 rồi `corepack enable` (mở PowerShell bằng *Run as administrator* nếu báo lỗi quyền), hoặc `npm i -g pnpm`.
- Docker Desktop cần bật **WSL 2**. Trước khi chạy lệnh `docker`, mở Docker Desktop và chờ báo *Engine running*.
- Python: trên Windows lệnh là `python` (hoặc `py`), không phải `python3`. Script pnpm của repo tự chọn đúng.
- Nên để repo ở đường dẫn ngắn, không dấu, không khoảng trắng (ví dụ `C:\dev\cnweb`) để tránh lỗi đường dẫn của Prisma/Python.
- Repo đã ép `eol=lf` (`.gitattributes`). Nếu Git hỏi về CRLF, giữ nguyên; đừng bật `core.autocrlf=true`.

| Việc | macOS / Linux | Windows (PowerShell) |
|---|---|---|
| Tạo file env từ mẫu | `cp .env.example .env` | `Copy-Item .env.example .env` |
| Đặt biến môi trường cho phiên | `export KEY=value` | `$env:KEY = "value"` |
| Python trong venv | `.venv/bin/python` | `.venv\Scripts\python.exe` |
| Kích hoạt venv | `source .venv/bin/activate` | `.venv\Scripts\Activate.ps1` |
| Xóa thư mục | `rm -rf thu-muc` | `Remove-Item -Recurse -Force thu-muc` |

Nếu PowerShell chặn `Activate.ps1` (*running scripts is disabled*), chạy một lần: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

Sau đó:

1. [apps/api](../../apps/api/README.md#chạy-cục-bộ): tạo `.env`, chạy migration, khởi động API và worker.
2. [apps/web](../../apps/web/README.md#chạy-cục-bộ): cấu hình Google OAuth, chạy `pnpm --filter @cnweb/web dev`.

## Thêm package mới

1. Đặt `name` trong `package.json` là `@cnweb/<tên>`; có script `dev`, `build`, `lint`, `test` nếu cần (root chạy bằng `pnpm -r --if-present`).
2. Không tạo `package-lock.json`/`yarn.lock`; dùng `pnpm install` ở root.
3. Thêm `.env.example` cho biến của app và cập nhật README của app.
4. Gói có script cài đặt (như Prisma) phải được cho phép trong `allowBuilds` của `pnpm-workspace.yaml`.
