# Đề thi JLPT các năm

Mục “Đề thi JLPT các năm” trong màn **Luyện thi JLPT** cho làm đề N2 theo từng phần (文字・語彙, 文法, 読解, 聴解) hoặc cả bài, luyện tùy chỉnh theo dạng bài/năm/từ khóa, và ôn câu sai. Port từ HackKanji (ADR 0003).

## Nội dung đề không nằm trong repo

Câu hỏi, đoạn văn, ảnh đề, script và audio là tài liệu có bản quyền (JEES/Japan Foundation; bản tái hiện của cộng đồng), audio nặng khoảng 1,2 GB. Vì vậy:

- Repo chỉ chứa giao diện (`apps/web/figma-ui/screens/PastPapers.tsx`), logic (`apps/web/figma-ui/lib/past-papers.ts`), store (`apps/web/figma-ui/lib/past-papers-store.ts`) và công cụ tạo dữ liệu (`scripts/jlpt/n2build.py`).
- Dữ liệu được tạo vào `apps/web/public/jlpt/`, thư mục này nằm trong `.gitignore`. **Không commit nó.**
- Khi chưa có dữ liệu, trang hiện “Chưa có dữ liệu đề thi” thay vì lỗi.
- Trước khi đưa lên website công khai, chủ dự án cần tự cân nhắc quyền sử dụng nội dung đề.

## Tạo dữ liệu

### Cách nhanh (sau khi clone): một lệnh, chỉ cần Docker Desktop

```sh
pnpm jlpt:data              # tải + tạo tất cả đề (~1,3 GB tải về, ~1,2 GB dữ liệu web, vài phút)
pnpm jlpt:data 2026-07      # chỉ một/vài đề để thử
```

Chạy được trên Windows (PowerShell, cmd), macOS và Linux; trên Windows nhớ mở Docker Desktop trước. Lệnh chạy `scripts/jlpt/build-data.mjs`: dựng container `python:3.12-slim`, cài `curl ffmpeg pymupdf pillow`, rồi chạy `fetch` và `build --web` bên dưới. Chạy lại thì bỏ qua file đã tải. Xong, tải lại trang **Luyện thi JLPT**.

### Cách thủ công

Yêu cầu: Python 3.10+, `pip install pymupdf pillow`, `ffmpeg`/`ffprobe`, quyền truy cập thư mục Google Drive chứa đề (ID trong `ROOT_FOLDER` của script).

Trên Windows thay `python3` bằng `python` (hoặc `py`); cần thêm `ffmpeg` trong PATH (ví dụ `winget install Gyan.FFmpeg`). Nếu `pip` báo *command not found*, dùng `python -m pip …` (macOS: `python3 -m pip …`).

```sh
python3 scripts/jlpt/n2build.py list            # liệt kê đề trên Drive, “MỚI” = chưa tạo
python3 scripts/jlpt/n2build.py fetch           # tải tất cả (hoặc: fetch 2026-12) vào .local/jlpt-work/
python3 scripts/jlpt/n2build.py build --web     # tạo apps/web/public/jlpt/n2/… (hoặc: build --web 2026-12)
```

Script tự tìm thư mục gốc repo nên chạy từ đâu cũng được; mọi lệnh dùng chung `.local/jlpt-work/`; `N2_WORK` và `N2_OUT` ghi đè thư mục làm việc và thư mục đầu ra. `build` kiểm tra số câu, đáp án, đoạn văn và vị trí ảnh của từng câu nghe, in `OK` hoặc `CHECK …`.

## Lưu trữ ngoài `public/`

Trên Vercel, đặt bốn biến sau cho service **api** trong môi trường Production rồi triển khai lại:

| Biến | Giá trị |
| --- | --- |
| `JLPT_R2_ACCOUNT_ID` | Account ID của Cloudflare |
| `JLPT_R2_BUCKET` | `cnweb-jlpt` |
| `JLPT_R2_ACCESS_KEY_ID` | Access Key ID của thông tin xác thực S3 |
| `JLPT_R2_SECRET_ACCESS_KEY` | Secret Access Key của thông tin xác thực S3 |

Tạo thông tin xác thực R2 với quyền **Object Read Only** cho riêng bucket này. Giữ Public Development URL tắt và lưu các đối tượng dưới prefix `jlpt/`. Để trống `NEXT_PUBLIC_JLPT_BASE` trên web để sử dụng đường dẫn mặc định.

Next.js ưu tiên file local trong `public/jlpt/`. Khi không có, request đi qua BFF tới NestJS. NestJS đọc JSON và cấp URL có chữ ký cho ảnh/audio. URL có hiệu lực một giờ và R2 xử lý HTTP Range để tua audio. Mục đề thi giữ quyền truy cập của giao diện hiện tại, kể cả với khách. Khóa R2 chỉ nằm trong môi trường server.

`NEXT_PUBLIC_JLPT_BASE` vẫn hỗ trợ URL CDN tùy chọn cho các môi trường đã cấu hình riêng.

## Tiến độ

Tiến độ từng câu, kết quả từng đề/phần, phiên đang làm và bộ lọc lưu trong trình duyệt (`localStorage`, key `cnweb-jlpt-past-v1`), không cần đăng nhập và chưa đồng bộ theo tài khoản. Đề luyện ngắn N5–N1 thì khác: chấm và lưu trên server (`/api/v1/study/exams`).
