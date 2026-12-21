<p align="center">
  <img src="apps/web/public/kotoba-icon.png" alt="" width="80" height="80">
</p>

<h1 align="center">Kotoba</h1>

<p align="center">
  Học tiếng Nhật qua video YouTube có phụ đề Nhật–Việt đồng bộ.
</p>

<p align="center">
  <a href="https://kotoba-lilac.vercel.app/">Dùng thử Kotoba</a> ·
  <a href="#chạy-trên-máy">Cài đặt</a> ·
  <a href="apps/extension/README.md">Extension Chrome</a> ·
  <a href="https://github.com/Kaio54547568/cnweb/releases">Bản phát hành</a>
</p>

<p align="center">
  <a href="https://github.com/Kaio54547568/cnweb/actions/workflows/ci.yml"><img src="https://github.com/Kaio54547568/cnweb/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI trên nhánh main"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="Giấy phép MIT"></a>
</p>

Kotoba giúp người Việt luyện nghe tiếng Nhật theo từng câu thoại. Khi gặp một từ mới, bạn có thể nghe lại câu chứa từ đó, xem cách đọc, tra nghĩa rồi lưu vào Sổ tay để ôn bằng flashcard.

## Tính năng

| Hoạt động | Cách học với Kotoba |
| --- | --- |
| Xem video | Chọn tập theo trình độ, bấm một câu để tua đến đúng đoạn và bật hoặc ẩn bản dịch tiếng Việt. |
| Luyện nghe | Dừng sau mỗi câu, nghe lại, nhập lời thoại rồi so sánh với câu gốc. |
| Tra cứu | Bật furigana, tra từ và kanji ngay trong phụ đề, lưu cả câu làm ví dụ. |
| Ôn tập | Chuyển từ vựng đã lưu thành flashcard, ôn theo lịch lặp lại ngắt quãng và theo dõi tiến độ. |
| Luyện thi | Làm bài JLPT và xem kết quả. Kho đề các năm cần [thiết lập dữ liệu riêng](docs/guides/jlpt-past-papers.md). |

**Học trực tiếp trên YouTube.** [Study with Puku](apps/extension/README.md) là extension Chrome của dự án. Bạn có thể xem phụ đề có sẵn trên YouTube, tìm bản đã duyệt trên Kotoba hoặc kết nối máy chủ Transcript riêng.

**Biên tập nội dung.** Tại `/editorial`, biên tập viên nhập phụ đề, chỉnh mốc thời gian, bổ sung bản dịch và duyệt bản nháp trước khi xuất bản. Video được phát qua YouTube IFrame Player.

<a id="chạy-local"></a>

## Chạy trên máy

Chuẩn bị **Node.js 22 trở lên**, **pnpm 12.18.0** theo [package.json](package.json) và **Docker Compose** để chạy PostgreSQL và Redis. Các lệnh dưới đây chạy từ thư mục gốc sau khi clone.

> Nếu máy Windows đã có môi trường `cnweb_local`, dùng [`pnpm local` và hướng dẫn dừng dịch vụ](scripts/README.md#chạy-bản-local-trên-windows). Với máy mới, làm theo các bước bên dưới. Xem thêm [hướng dẫn PowerShell](docs/guides/getting-started.md#người-dùng-windows).

### 1. Cài đặt và khởi động dịch vụ dữ liệu

```sh
git clone https://github.com/Kaio54547568/cnweb.git
cd cnweb
pnpm install --frozen-lockfile
docker compose -f infra/docker-compose.yml up -d --wait
```

### 2. Cấu hình API và web

Tạo hai tệp cấu hình từ mẫu nếu chưa có. Trên macOS và Linux, dùng các lệnh sau.

```sh
cp -n apps/api/.env.example apps/api/.env
cp -n apps/web/.env.example apps/web/.env.local
```

Trên Windows, dùng PowerShell.

```powershell
if (!(Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
if (!(Test-Path apps/web/.env.local)) { Copy-Item apps/web/.env.example apps/web/.env.local }
```

| Tệp | Cấu hình cần kiểm tra |
| --- | --- |
| `apps/api/.env` | Trỏ `DATABASE_URL` tới PostgreSQL tại `127.0.0.1:5433` và `REDIS_URL` tới Redis tại `127.0.0.1:6380`. |
| `apps/web/.env.local` | Đặt `AUTH_URL=http://localhost:3000` và `BACKEND_URL=http://127.0.0.1:3001`. |
| Cả hai tệp | Dùng cùng một giá trị `BACKEND_ASSERTION_KEY` để API xác minh yêu cầu từ web. |

Chạy lệnh sau **hai lần**. Dùng kết quả đầu cho `BACKEND_ASSERTION_KEY` và kết quả thứ hai cho `AUTH_SECRET` của web. Giữ các khóa này ngoài Git.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Để đăng nhập, [cấu hình Google OAuth](apps/web/README.md#chạy-cục-bộ) với URI chuyển hướng `http://localhost:3000/api/auth/callback/google`. Điền `AUTH_GOOGLE_ID` và `AUTH_GOOGLE_SECRET` vào cấu hình web.

### 3. Build API và áp dụng migration

Kiểm tra `DATABASE_URL` đang trỏ tới cơ sở dữ liệu phát triển. Nếu cơ sở dữ liệu đã có dữ liệu, đọc [hướng dẫn chuyển đổi](docs/architecture/database.md) trước khi chạy migration.

```sh
pnpm --filter @cnweb/api build
pnpm --filter @cnweb/api db:migrate:deploy
```

### 4. Khởi động ứng dụng

Mở ba terminal tại thư mục gốc và chạy mỗi lệnh trong một terminal riêng.

| Tiến trình | Lệnh |
| --- | --- |
| API | `pnpm --filter @cnweb/api start:api` |
| Worker | `pnpm --filter @cnweb/api start:worker` |
| Web và CMS | `pnpm --filter @cnweb/web dev --hostname localhost` |

Để worker tạo furigana, [cài SudachiPy và đặt `PYTHON_BIN`](apps/api/README.md#chạy-cục-bộ) trước khi khởi động worker. Bạn có thể chạy web và CMS mà không cần khởi động dịch vụ Transcript.

### 5. Kiểm tra kết nối và thêm nội dung

1. Mở [API readiness](http://127.0.0.1:3001/api/v1/health/ready). HTTP `200` cho biết API kết nối được PostgreSQL và tìm thấy các cột cần thiết. Nếu gặp `503`, xem [hướng dẫn chẩn đoán](docs/guides/api-readiness.md).
2. Mở [Kotoba trên localhost](http://localhost:3000). Kho video có thể trống sau khi chạy migration. Đăng nhập Google để tạo tài khoản, sau đó [cấp quyền biên tập](apps/api/README.md#quản-lý-vai-trò) cho tài khoản thử nghiệm.
3. Vào [CMS](http://localhost:3000/editorial), [nhập phụ đề](docs/guides/transcript-ingest.md), duyệt và xuất bản một tập ở chế độ `SAMPLE`. Mở cửa sổ riêng tư để kiểm tra khách có thể xem tập đó.

Để dừng, nhấn **Ctrl+C** trong từng terminal rồi chạy `docker compose -f infra/docker-compose.yml stop`. Dữ liệu trong volume được giữ lại.

## Kiến trúc

Trình duyệt gọi `/api/v1/*` trên Next.js. Lớp BFF chuyển tiếp yêu cầu tới NestJS, nơi kiểm tra quyền và truy cập PostgreSQL qua Prisma. API và worker dùng chung mã nguồn nhưng chạy thành hai tiến trình. Worker nhận tác vụ nền qua BullMQ và Redis.

| Thư mục | Vai trò |
| --- | --- |
| [`apps/web`](apps/web/README.md) | Giao diện người học, CMS, Auth.js và BFF trên Next.js. |
| [`apps/api`](apps/api/README.md) | REST API, [OpenAPI cục bộ](http://127.0.0.1:3001/api/v1/openapi.json), migration và worker xử lý phụ đề. |
| [`apps/transcript`](apps/transcript/README.md) | Dịch vụ FastAPI tùy chọn dùng Python ≥ 3.10 để nhận dạng giọng nói và tạo phụ đề song ngữ. |
| [`apps/extension`](apps/extension/README.md) | Extension Chrome Manifest V3 hiển thị phụ đề và tra từ ngay trên trang. |
| [`infra`](infra/README.md) | Docker Compose cho PostgreSQL 18 và Redis 7. |
| [`scripts`](scripts/README.md) | Công cụ chạy môi trường phát triển và chuẩn bị dữ liệu. |

## Kiểm thử và đóng góp

```sh
pnpm lint
pnpm test
node --test apps/extension/tests/*.test.cjs
```

`pnpm test` chạy các gói có script `test`. Bộ kiểm thử extension chạy riêng ở dòng cuối. [GitHub Actions](.github/workflows/ci.yml) còn build API và web, kiểm tra migration, chạy smoke test API và worker cùng các bộ kiểm thử nghiệp vụ.

Tạo nhánh từ `main`, giới hạn mỗi Pull Request trong một mục đích và làm theo [hướng dẫn đóng góp](CONTRIBUTING.md). Không commit khóa bí mật, dữ liệu cá nhân hoặc nội dung chưa có quyền phân phối.

## Tài liệu

- [Phạm vi sản phẩm](docs/product/overview.md) · [Kiến trúc backend](docs/architecture/backend-architecture.md) · [Mô hình dữ liệu](docs/architecture/database.md)
- [Nhập từ điển](apps/api/README.md#bước-4--từ-điển-sổ-tay-và-tiến-độ) · [Nguồn phụ đề tiếng Nhật](docs/guides/japanese-video-transcript-sources.md) · [Dữ liệu đề JLPT](docs/guides/jlpt-past-papers.md)
- [Quyết định kiến trúc](docs/adr/README.md) · [Triển khai web và API trên Vercel](docs/adr/0004-web-va-api-tren-vercel.md)

## Giấy phép và ghi công

Kotoba lấy cảm hứng từ Akaiwa. [ADR 0003](docs/adr/0003-gop-hackkanji-va-transcript-video.md) ghi lại các thành phần tích hợp từ HackKanji và transcript-video.

[Giấy phép MIT](LICENSE) áp dụng cho mã nguồn và tài liệu mà nhóm Kotoba có quyền cấp phép. JMdict và KANJIDIC2 tuân theo [giấy phép EDRDG](https://www.edrdg.org/edrdg/licence.html). Xem [điều khoản và ghi công bên thứ ba](THIRD_PARTY_NOTICES.md) trước khi sử dụng lại video, phụ đề, âm thanh, hình ảnh hoặc đề thi.
