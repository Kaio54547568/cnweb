# Web Next.js

Web chạy danh mục, đăng nhập Google qua Auth.js và trang biên tập. [Backend NestJS](../api/README.md) sở hữu tài khoản, vai trò và transcript.

Hai lớp giao diện cùng tồn tại:

- **Giao diện Figma** (`figma-ui/`, route `/` và `/wireframes`): Trang chủ, Kho nội dung, Xem tập, Hồ sơ/Đăng nhập, Sổ tay, đã nối API thật qua BFF cùng origin (`/api/v1/*`). Đăng nhập chỉ Google (Auth.js, `SessionProvider` trong `components/figma-app.tsx`). Cấu trúc: `screens/` (mỗi màn hình một file), `lib/api.ts` (client + kiểu phản hồi), `lib/mappers.ts` (API → kiểu giao diện), `components/YouTubePlayer.tsx` (IFrame, đồng bộ phụ đề), `components/appState.ts` (trạng thái dùng chung). Các trường API chưa có (ảnh bìa, thời lượng, từ loại…) được đọc sẵn dạng tùy chọn và ẩn khi thiếu; xem [docs/guides/yeu-cau-api-backend.md](../../docs/guides/yeu-cau-api-backend.md). `data/mockData.ts` chỉ còn dùng cho trang trình diễn design system và wireframes.
- **Trang nối API thật** (`app/(legacy)/`: `/catalog`, `/account`, `/learning`, `/editorial`): giao diện tham chiếu của backend, đã có đăng nhập Google, phân quyền và CMS. `/catalog` đã dùng Tailwind theo token Figma.

- **Ôn tập, Luyện thi JLPT, Tiến độ** (`screens/FlashcardsScreen.tsx`, `ExamsScreen.tsx`, `PastPapers.tsx`, `ProgressScreen.tsx`): port từ HackKanji ([ADR 0003](../../docs/adr/0003-gop-hackkanji-va-transcript-video.md)). Flashcard SM-2, đề luyện và tiến độ gọi `/api/v1/study/*` (cần đăng nhập). Đề JLPT các năm chạy trên trình duyệt, đọc dữ liệu ở `public/jlpt` (không commit, xem [hướng dẫn](../../docs/guides/jlpt-past-papers.md)).

Design tokens ở `app/globals.css`. Chưa làm: CMS theo Figma (đang dùng `/editorial`), URL riêng cho từng màn hình (hiện chuyển màn bằng state, chưa có route/back-button).

## Kiểm tra nhanh trên localhost

- Mở Docker Desktop và chạy `docker compose -f infra/docker-compose.yml up -d --wait redis` ở thư mục gốc nếu API dùng Redis local. Bước kiểm tra giới hạn đăng nhập cần Redis kể cả khi PostgreSQL đã chạy trên Supabase.
- Với máy đã cấu hình, chạy `pnpm --filter @cnweb/api start:api` sau khi build API và `pnpm --filter @cnweb/web dev --hostname localhost` trong hai terminal. Mở `http://localhost:3000`. Khởi động lại web sau khi đổi cấu hình Google.
- Trang JLPT ưu tiên tệp trong `public/jlpt` rồi đến API local. Khi API trả 503 và `AUTH_URL=http://localhost:3000`, web ngoài Vercel thử lấy đề và tài nguyên công khai từ Kotoba production. Cần Internet, không cần triển khai lại hoặc sao chép khóa R2. Yêu cầu này không chuyển tiếp cookie hay thông tin tài khoản.
- Nếu máy dùng chung cơ sở dữ liệu với production, thao tác ghi như lưu từ và cập nhật tiến độ vẫn ghi vào cơ sở dữ liệu đó. Dùng tài khoản thử hoặc cơ sở dữ liệu riêng khi cần tách dữ liệu.

## Chạy cục bộ

1. Chạy PostgreSQL, Redis, migration, API và worker theo README của backend.
2. Tạo `.env.local` từ `.env.example` (`cp .env.example .env.local` trên macOS/Linux, `Copy-Item .env.example .env.local` trên PowerShell). Dùng `AUTH_URL=http://localhost:3000` và `BACKEND_URL=http://127.0.0.1:3001` theo mặc định.
3. Tạo OAuth client loại Web application trong Google Cloud. Thêm redirect URI chính xác `http://localhost:3000/api/auth/callback/google`, rồi điền `AUTH_GOOGLE_ID` và `AUTH_GOOGLE_SECRET`. Nếu ứng dụng OAuth đang ở chế độ Testing, thêm tài khoản dùng để thử vào danh sách test users. [Hướng dẫn Auth.js cho Google](https://authjs.dev/getting-started/providers/google)
4. Sinh hai chuỗi ngẫu nhiên riêng cho `AUTH_SECRET` và `BACKEND_ASSERTION_KEY`. Có thể dùng lệnh sau hai lần (chạy được cả trên PowerShell). Đặt cùng `BACKEND_ASSERTION_KEY` trong môi trường NestJS và Next.js. Giữ cả hai khóa ở server.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
pnpm install
pnpm dev
```

Mở `http://localhost:3000` và đăng nhập Google. Tài khoản mới có vai trò `LEARNER`. Để kiểm tra CMS, sao chép ID tài khoản trên trang chủ, chạy lệnh cấp `EDITOR` ở backend rồi tải lại trang.

## Kiểm tra quyền xem

Trong CMS, ghi quyền cho bản nháp rồi lưu một chỉnh sửa để tạo bản mới. Trạng thái quyền phải tải lại và yêu cầu ghi quyền cho bản mới. Để xử lý tệp JSON hoặc thay một lần nhập lỗi, xem [hướng dẫn nhập lại phụ đề](../../docs/guides/transcript-ingest.md#nhập-lại-tệp-và-xử-lý-lỗi).

Tạo hoặc tìm tập theo tiêu đề ở trang biên tập. Nhập phụ đề, sửa bản dịch và chọn người nói trong bảng theo câu, sau đó lưu bản nháp rồi duyệt xuất bản. Nút làm mới trạng thái NLP giữ các chỉnh sửa chưa lưu. Tìm tập theo tên tập, series hoặc kênh trên trang chủ. Dùng cửa sổ riêng tư để kiểm tra khách thấy metadata nhưng chỉ xem được tập đã đánh dấu mẫu. Đổi lại thành “Cần đăng nhập” để kiểm tra quyền có hiệu lực ngay.

Next.js chuyển tiếp các đường dẫn ứng dụng được cho phép. Khi gửi thao tác ghi, trình duyệt phải gửi JSON từ origin cấu hình trong `AUTH_URL`. Cookie phiên chỉ được đọc bởi Auth.js, còn NestJS nhận xác nhận có chữ ký hạn tối đa 30 giây và tự tra quyền hiện hành. Endpoint tạo tài khoản từ danh tính Google chỉ dùng cho callback server-to-server.

Trên staging, đặt `AUTH_URL` là URL HTTPS công khai của web, thêm URI callback tương ứng vào cấu hình Google, dùng khóa riêng của staging và cấu hình `BACKEND_URL` trỏ đến API staging.

## Kiểm tra tính năng học

Chạy `pnpm --filter @cnweb/web test` để kiểm tra phiên làm bài, yêu cầu ôn thẻ, tự dừng phụ đề và thao tác ghi từ tab cũ. Khi đổi tài khoản trong cùng tab, màn xem lấy lại tập theo ID và nạp vị trí của tài khoản mới. Web từ chối ghi vị trí hoặc Sổ tay nếu tài khoản gửi thao tác khác phiên hiện tại.

Để thử chế độ tự dừng, chọn vài câu ngắn liền nhau ở cuối tập rồi bật **Mỗi câu** ở tốc độ 2×. Nếu nhiều câu kết thúc giữa hai lần đọc thời gian, nhấn **Tiếp tục** hoặc **Space** để xem lần lượt từng câu trước khi video phát lại. Chế độ **Nói theo** tự chuyển sau mỗi lần đếm ngược. Nhấn **R** để nghe lại câu đang dừng. Tua, đổi độ lệch phụ đề hoặc tắt tự dừng sẽ bỏ các câu đang chờ.

Để thử **Luyện nghe**, mở một tập có video và phụ đề hội thoại, đổi chế độ từ **Xem** sang **Luyện nghe**. Phát một câu rồi nhập lại lời nghe được, mở gợi ý nếu cần và chọn **So sánh với câu gốc**. Video dừng ở cuối câu đã chọn; dùng các nút nghe lại hoặc chuyển câu để tiếp tục. Câu gốc chỉ xuất hiện khi tự mở gợi ý hoặc khi so sánh. Bài làm và điểm không gửi lên API.

Khi Puku chưa trả lời được, câu hỏi vẫn hiện trong hội thoại với nút **Thử lại**. Gửi lại câu đó hoặc chọn câu gợi ý sẽ giữ nguyên nội dung đang nhập. Kiểm tra thao tác này bằng `pnpm --filter @cnweb/web test`.

Sau khi nạp dữ liệu từ điển theo README backend, mở tập đã xuất bản và tra từ hoặc kanji. Đăng nhập để lưu từ, lưu câu và ghi tiến độ. Trang **Sổ tay và Xem tiếp** hiển thị các mục đó. Biên tập viên có thể gỡ xuất bản để kiểm tra rằng mục đã lưu không còn trả phụ đề. Trang **Tài khoản** cho phép xóa dữ liệu học và phiên đăng nhập hiện tại.
