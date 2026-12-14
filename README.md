# KOTOBA: Xây dựng nền tảng website hỗ trợ học tiếng Nhật thông qua video tương tác tích hợp AI

**Học tiếng Nhật qua video, từ câu thoại đến flashcard.**

Kotoba giúp người Việt xem video với phụ đề Nhật–Việt, tra từ ngay trong ngữ cảnh và lưu lại những gì muốn ôn. Repo GitHub có tên `cnweb`.

[Thử Kotoba](https://kotoba-lilac.vercel.app/) · [Tài liệu dự án](docs/product/overview.md) · [Releases](https://github.com/Kaio54547568/cnweb/releases)

## Bạn có thể làm gì?

- **Xem và tra cứu:** theo dõi phụ đề đồng bộ, bật furigana và tra từ ngay trong câu thoại.
- **Lưu và ôn:** đưa từ hoặc câu vào Sổ tay, chuyển từ đã lưu sang flashcard và ôn theo lịch lặp lại ngắt quãng.
- **Luyện JLPT:** làm đề luyện và xem tiến độ học. Kho đề các năm cần thiết lập riêng.
- **Biên tập phụ đề:** CMS hỗ trợ quy trình nhập và xuất bản; dịch vụ transcript và extension Chrome là các thành phần riêng.

## Kiến trúc

| Thành phần | Mục đích |
| --- | --- |
| [`apps/web`](apps/web/README.md) | Next.js, Auth.js và lớp kết nối web với API |
| [`apps/api`](apps/api/README.md) | NestJS, Prisma/PostgreSQL; worker BullMQ dùng Redis |
| [`apps/transcript`](apps/transcript/README.md) | Dịch vụ Python tạo transcript song ngữ |
| [`apps/extension`](apps/extension/README.md) | Extension Chrome MV3 cho phụ đề và tra từ trên YouTube |
| [`infra`](infra/README.md) | Docker Compose cho PostgreSQL và Redis |

Xem thêm [kiến trúc backend](docs/architecture/backend-architecture.md), [mô hình dữ liệu](docs/architecture/database.md) và [ADR tích hợp HackKanji / transcript-video](docs/adr/0003-gop-hackkanji-va-transcript-video.md).

## Chạy trên máy

Nếu máy Windows đã có môi trường phát triển riêng `cnweb_local`, chạy `pnpm local` từ thư mục gốc. Xem [điều kiện, nguồn dữ liệu và cách dừng](scripts/README.md#chạy-bản-local-trên-windows).

Cần **Node.js ≥ 22**, **pnpm** và **Docker**.

```bash
git clone https://github.com/Kaio54547568/cnweb.git
cd cnweb
pnpm install
docker compose -f infra/docker-compose.yml up -d --wait
```

1. Theo [hướng dẫn API](apps/api/README.md#chạy-cục-bộ) để cấu hình biến môi trường, chạy migration, rồi khởi động API và worker.
2. Theo [hướng dẫn web](apps/web/README.md#chạy-cục-bộ) để cấu hình đăng nhập và chạy `pnpm --filter @cnweb/web dev`. Mở [localhost:3000](http://localhost:3000).
3. Nếu dùng pipeline transcript, xem [hướng dẫn Python](apps/transcript/README.md). Nếu dùng dữ liệu đề JLPT, xem [hướng dẫn riêng](docs/guides/jlpt-past-papers.md).

Dùng Windows? Xem [thiết lập PowerShell và Docker Desktop](docs/guides/getting-started.md#người-dùng-windows).

## Kiểm thử và đóng góp

```bash
pnpm lint
pnpm test
```

[GitHub Actions](.github/workflows/ci.yml) build web/API, kiểm tra migration trên PostgreSQL tạm và chạy smoke test API/worker. Xem [CONTRIBUTING.md](CONTRIBUTING.md) trước khi mở PR. Không đưa secret, dữ liệu người học hoặc media không có quyền phân phối vào repo.

## Dữ liệu và ghi công

Kotoba là dự án nhóm, lấy cảm hứng từ Akaiwa. Các phần tích hợp từ HackKanji và transcript-video được ghi trong ADR ở trên. Dữ liệu **JMdict** và **KANJIDIC2** đến từ [EDRDG và theo giấy phép của EDRDG](https://www.edrdg.org/edrdg/licence.html). Video nhúng, phụ đề hoặc dữ liệu đề thi của bên thứ ba có thể có quyền sử dụng riêng; không mặc định được phân phối lại vì repo công khai.

## Giấy phép

Mã nguồn Kotoba do nhóm có quyền cấp phép được phát hành theo [MIT](LICENSE). Xem [phạm vi và ghi công bên thứ ba](THIRD_PARTY_NOTICES.md). MIT không tự động áp dụng cho từ điển, video, phụ đề, đề thi hoặc thành phần có điều khoản riêng.
