# 0003. Gộp HackKanji và transcript-video vào cnweb

- Trạng thái: Accepted
- Ngày: 2026-12-08

## Bối cảnh

Ngoài cnweb, nhóm có hai repo cùng thư mục `Web/` làm về học tiếng Nhật:

- **transcript-video**: dịch vụ Python (FastAPI, SudachiPy, ASR sherpa-onnx, dịch bằng Claude, hàng đợi BullMQ `transcript`), frontend HTML thuần và extension Chrome (MV3). Đây là bản mới hơn của `prototypes/transcript-tool`.
- **HackKanji** (NhaiKanji): một ứng dụng Next.js 15 riêng (npm, Tailwind v3, next-intl, Prisma riêng 35 bảng, Auth.js riêng) gồm dashboard, flashcard SRS, ngữ pháp, đề JLPT, game, shop, cộng đồng.

Chủ dự án muốn cnweb là repo chính, các chức năng đã làm được đưa về đây, đồng nhất và không xung đột.

## Quyết định

1. **transcript-video → `apps/transcript` + `apps/extension`.** Giữ nguyên mã Python và cấu trúc thư mục (`backend/`, `frontend/`, `scripts/`, `docs/`) để không phá đường dẫn tương đối; thêm `package.json` (`@cnweb/transcript`) với script `serve`, `worker`, `test:py`… không trùng tên `dev/test/build/lint` nên `pnpm dev|test|build` ở root không đòi Python. Mặc định Redis trỏ cổng 6380 của `infra/docker-compose.yml`; hàng đợi `transcript` khác các hàng đợi của `apps/api` (`subtitle-enrichment`, `platform-smoke`). Extension MV3 thay thư mục giữ chỗ `apps/extension`. `prototypes/transcript-tool` bị gỡ vì mọi file của nó đều có (hoặc đã được cập nhật) trong `apps/transcript`.
2. **HackKanji: chỉ port ba tính năng** vào kiến trúc hiện có (Next.js 16 + Kaio design ở `apps/web`, NestJS + Prisma ở `apps/api`), không mang theo app Next.js thứ hai, Prisma/Auth riêng hay next-intl:
   - **Flashcard SRS (SM-2)**: bảng `decks`, `review_cards`, `review_logs`; 6 bộ thẻ mẫu; chép từ đã lưu trong Sổ tay vào bộ thẻ (`review_cards.entry_id` → `dictionary_entries`). Lịch ôn tính trên server.
   - **Luyện thi JLPT**: 5 đề luyện ngắn (N5–N1) có đáp án và giải thích, chấm trên server, bảng `exam_attempts`. Đề các năm (N2) giữ cách làm của HackKanji: nội dung có bản quyền sinh bằng `scripts/jlpt/n2build.py` vào `apps/web/public/jlpt/` (gitignore), tiến độ lưu trên trình duyệt.
   - **Tiến độ**: bảng `study_days` (một dòng/tài khoản/ngày theo giờ Việt Nam) cộng dồn lượt ôn, đề đã làm và lượt lưu vị trí xem video; từ đó tính chuỗi ngày học, kỷ lục và heatmap 91 ngày.
   Các phần còn lại của HackKanji (game, shop, cộng đồng, bài nghe/shadowing, thư viện ngữ pháp, gamification XP) không port; repo HackKanji vẫn giữ nguyên để tham khảo.
3. Dữ liệu học mới gắn với `accounts` và bị xóa khi người dùng đóng tài khoản, giống bookmark/checkpoint.

## Hệ quả

- Flashcard SRS, luyện tập và bảng học vốn thuộc Giai đoạn 2 trong `docs/product/overview.md`; ADR này ghi nhận chủ dự án quyết định làm sớm. Thanh toán, giáo trình, cộng đồng sub vẫn ngoài phạm vi.
- Có hai nơi xử lý tiếng Nhật bằng SudachiPy: `apps/api/nlp` (furigana cho CMS) và `apps/transcript` (pipeline đầy đủ). Hướng tiếp theo: CMS nhận transcript JSON xuất từ `apps/transcript` (`/api/videos/{id}/export.json`) làm bản nháp, rồi bỏ phần trùng.
- `apps/transcript` cần Python ≥ 3.10; CI hiện chưa chạy pytest của nó (cài model/thư viện nặng). Chạy `pnpm --filter @cnweb/transcript test:py` trước khi sửa pipeline.
- Extension vẫn là JavaScript thuần, chưa chuyển sang WXT/Plasmo và chưa đăng nhập tài khoản cnweb; nó gọi trực tiếp `apps/transcript` (mặc định `http://localhost:8000`).
