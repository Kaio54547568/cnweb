# KOTOBA: công nghệ và API trong bản demo

Tên đầy đủ: **KOTOBA: Xây dựng nền tảng website hỗ trợ học tiếng Nhật thông qua video tương tác tích hợp AI**.

## Khi người học xem một tập, thành phần nào làm gì?

| Thành phần | Chức năng thực tế | Điểm mở mã khi thuyết trình |
|---|---|---|
| Next.js, React, TypeScript, Tailwind CSS | Trang chủ khởi tạo giao diện React. Màn xem quản lý câu đang chọn và chế độ luyện. Tailwind kết hợp CSS riêng. | [Trang chủ](../../apps/web/app/%28figma%29/page.tsx), [WatchScreen](../../apps/web/figma-ui/screens/WatchScreen.tsx), [CSS](../../apps/web/app/globals.css) |
| YouTube IFrame Player | Lấy thời gian video, quy đổi theo đầu đoạn. Đồng hồ phụ đề chọn câu và xử lý tự dừng. Phát đúng tập không chứng minh từng câu đã khớp âm thanh. | [YouTubePlayer](../../apps/web/figma-ui/components/YouTubePlayer.tsx), [cue-timing](../../apps/web/figma-ui/lib/cue-timing.ts) |
| Auth.js và lớp trung gian Next.js (BFF) | Đăng nhập Google, đọc phiên, kiểm tra đường dẫn và phương thức trước khi chuyển yêu cầu sang API. | [auth.ts](../../apps/web/auth.ts), [route.ts](../../apps/web/app/api/v1/%5B...path%5D/route.ts), [backendFetch](../../apps/web/lib/backend.ts) |
| NestJS | Định tuyến, xác định người dùng và kiểm tra quyền. Được liệt kê trong kho không đồng nghĩa được phát hay đọc phụ đề. | [Khởi tạo API](../../apps/api/src/api.ts), [quyền biên tập](../../apps/api/src/identity/identity.ts), [quyền đọc](../../apps/api/src/catalog/access.ts) |
| Prisma và PostgreSQL | Lưu tài khoản, phiên bản phụ đề, mục Sổ tay và lịch ôn. Một câu có ID riêng, khác dòng văn bản của từng phiên bản. | [Schema](../../apps/api/prisma/schema.prisma), [Prisma Client](../../apps/api/src/database.ts), [Sổ tay](../../apps/api/src/learning/learning.ts) |
| BullMQ, Redis và worker | Worker riêng xử lý công việc phụ đề qua BullMQ. Redis còn phục vụ giới hạn lượt gọi. Luồng nhập transcript có bộ xử lý riêng, không phải mọi tác vụ đều qua BullMQ. | [Worker](../../apps/api/src/worker.ts), [hàng đợi](../../apps/api/src/subtitles/editorial-worker.ts), [nhập](../../apps/api/src/subtitles/transcript-ingest.ts), [giới hạn](../../apps/api/src/rate-limit.ts) |
| Python và SudachiPy | Worker gọi Python để tách từ và tạo furigana. Dịch vụ FastAPI chuẩn bị transcript chạy riêng, không cần gọi mỗi lần phát video. | [Bộ gọi Python](../../apps/api/src/subtitles/furigana.ts), [furigana.py](../../apps/api/nlp/furigana.py), [FastAPI](../../apps/transcript/backend/app/main.py) |
| Puku và Gemini | Puku có thể trả lời hướng dẫn có sẵn. Khi gợi ý video, Puku xét danh mục và các ghi chú. Nếu thiếu khóa Gemini, một số gợi ý vẫn có thể trả cục bộ. | [Puku.answer](../../apps/api/src/puku/puku.ts), [lọc gợi ý](../../apps/api/src/puku/video-context.ts), [ghi chú](../../apps/api/src/puku/video-summaries.json) |
| Cloudflare R2 và bộ nhớ trình duyệt | API cung cấp tài nguyên đề JLPT nếu đã cấu hình R2. Bài đang làm trong phần đề các năm lưu ở trình duyệt, khác với bài luyện ngắn chấm trên server. | [Tài nguyên JLPT](../../apps/api/src/study/jlpt-assets.ts), [lưu đề](../../apps/web/figma-ui/lib/past-papers-store.ts), [bài luyện](../../apps/api/src/study/study.ts) |

## Đối chiếu API

Bảng dưới ghi các cặp phương thức và đường dẫn của controller NestJS, sau tiền tố `/api/v1`. Nhiều phương thức trên cùng một đường dẫn tính riêng. Đây là danh mục trong mã, không phải kết quả gọi thành công mọi API trên production.

| Nhóm và mã nguồn | Phương thức và đường dẫn | Phạm vi |
|---|---|---|
| [Vận hành](../../apps/api/src/api.ts) | `GET /health/live`, `GET /health/ready`, `POST /internal/smoke` | Kiểm tra trực tiếp trên API. Smoke cần token riêng và tạo tác vụ thử. |
| [Tài khoản](../../apps/api/src/identity/identity.ts), [đóng tài khoản](../../apps/api/src/identity/account-closure.ts) | `POST /identity/login-limit`, `POST /identity/google-login`, `GET/PATCH/DELETE /identity/me` | Hai POST do phía server gọi. Các thao tác cá nhân cần đăng nhập. |
| [Kho video](../../apps/api/src/catalog/catalog.ts) | `GET /episodes`, `GET /episodes/filters`, `GET /episodes/:episodeId`, `GET /series`, `GET /series/:slug` | Danh sách công khai. Chi tiết phụ thuộc quyền xem và trạng thái tập. |
| [Từ điển](../../apps/api/src/dictionary/dictionary.ts), [trợ lý](../../apps/api/src/puku/puku.ts) | `GET /dictionary?q=水`, `POST /puku` | Khách tra từ có giới hạn. Ngoài hướng dẫn có sẵn, Puku yêu cầu tài khoản. |
| [Sổ tay và xem tiếp](../../apps/api/src/learning/learning.ts) | `GET/POST /learning/bookmarks`, `GET /learning/bookmarks/summary`, `GET /learning/bookmarks/status`, `DELETE /learning/bookmarks/:key`, `GET /learning/checkpoints`, `GET/PUT /learning/checkpoints/:episodeId` | Dữ liệu của người đăng nhập. |
| [Bộ thẻ](../../apps/api/src/study/study.ts) | `GET/POST /study/decks`, `GET/PATCH/DELETE /study/decks/:id`, `GET /study/starter-decks`, `POST /study/starter-decks/:id/import`, `POST /study/decks/:id/cards`, `POST /study/decks/:id/bookmarks` | Tạo bộ, nhập thẻ mẫu hoặc từ đã lưu. |
| [Ôn và tiến độ](../../apps/api/src/study/study.ts) | `GET /study/decks/:id/due`, `GET /study/due`, `PATCH/DELETE /study/cards/:id`, `POST /study/cards/:id/review`, `GET /study/dashboard` | Lấy thẻ đến hạn, chấm thẻ và tổng hợp tiến độ theo tài khoản. |
| [Đề luyện](../../apps/api/src/study/study.ts), [R2](../../apps/api/src/study/jlpt-assets.ts) | `GET /study/exams`, `GET /study/exams/:id`, `POST /study/exams/:id/attempts`, `GET /study/attempts/:id`, `GET /jlpt/*asset` | Bài luyện cần tài khoản. Tài nguyên đề các năm có quy tắc đường dẫn riêng. |
| [CMS: tập](../../apps/api/src/subtitles/editorial-http.ts) | `GET/POST /editorial/episodes`. Sau `/editorial/episodes/:episodeId/`: `PUT visibility`, `GET/PUT draft`, `DELETE publication`, `POST/DELETE approval`, `POST publish` | Biên tập viên. Lưu nháp, duyệt và xuất bản là ba thao tác riêng. |
| [CMS: phân nhóm](../../apps/api/src/subtitles/editorial-http.ts) | `GET/POST /editorial/channels`, `GET/POST /editorial/series`, `PATCH /editorial/series/:seriesId`, `PUT /editorial/episodes/:episodeId/grouping`, `GET/POST /editorial/episodes/:episodeId/speakers` | Biên tập viên. |
| [CMS: nhập](../../apps/api/src/subtitles/editorial-http.ts) | `POST /editorial/imports`, `GET /editorial/imports/:episodeId`. Sau `/editorial/imports/:episodeId/`: `POST discover`, `POST queue`, `POST retry`, `PUT transcript-rights` | Biên tập viên. Đưa vào hàng đợi chưa có nghĩa là đã xuất bản. |
| [Xem trước](../../apps/api/src/subtitles/editorial-http.ts) | `GET /preview`, `GET /preview/player.js` | Trang và mã trình phát xem trước. |

- Xem `GET /api/v1/openapi.json` trên **NestJS trực tiếp** sau khi chạy [API local](../../apps/api/README.md). Route smoke nội bộ không nằm trong OpenAPI. Không lấy danh sách OpenAPI làm danh sách quyền mà Next.js chuyển tiếp.
- [Auth.js](../../apps/web/app/api/auth/%5B...nextauth%5D/route.ts) xử lý `/api/auth/*` trên Next.js. [FastAPI](../../apps/transcript/backend/app/main.py) có đường dẫn `/api/jobs`, `/api/videos`, `/api/analyze-ja` của riêng dịch vụ transcript. Hai nhóm này không thuộc NestJS.
- Trên môi trường thử, kiểm tra cả `GET /api/v1/series` và `GET /api/v1/episodes?page=1`. Kiểm tra tiến trình còn chạy không thay thế được phép thử đọc danh mục.

## Theo dấu một lượt ôn

1. Bấm **Thêm từ Sổ tay**. [Giao diện](../../apps/web/figma-ui/screens/FlashcardsScreen.tsx) gọi [importBookmarks](../../apps/web/figma-ui/lib/api.ts). Server lấy mục **từ điển** có nghĩa, bỏ qua từ đã có cùng mã trong bộ. Câu thoại lưu riêng không tự thành thẻ.
2. Mở thẻ đến hạn, tự nhớ nghĩa rồi lật và chọn một mức. Client gửi `rating`, `reviewId` và `cardVersion`.
3. [Study.review](../../apps/api/src/study/study.ts) kiểm tra lượt trùng và phiên bản cũ trước khi gọi [scheduleReview](../../apps/api/src/study/srs.ts). Cập nhật thẻ, ghi lịch sử và ghi hoạt động trong một giao dịch. Gửi lại cùng lượt không cộng hai lần. Thẻ đã đổi ở tab khác có thể trả `409 STALE_CARD`.

[Kiểm thử lịch ôn](../../apps/api/tests/study-logic.test.cjs) kiểm tra các khoảng thời gian. [Kiểm thử API học tập](../../apps/api/tests/study-api.test.cjs) kiểm tra cả nhập trùng, gửi lại lượt ôn và tranh chấp phiên bản. Xem [CI](../../.github/workflows/ci.yml) để tái lập trên PostgreSQL và Redis thử nghiệm. Không dùng dữ liệu thật để chạy test.

[Slide Flashcard và lời demo](flashcard-slide.md)
