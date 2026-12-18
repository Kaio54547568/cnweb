# Kotoba: đo API + trợ lý qua đúng BFF của web

Đây là **đo tải local có giới hạn**, không phải script bắn vào URL tuỳ ý. Các port, tên DB và các kịch bản được cố định trong mã. Không dùng key Gemini, OAuth, tài khoản, DB, Redis, quota hay website thật. Không chạy trên máy đang phục vụ production. [Báo cáo lần đo đầu](2026-12-18-local.md).

## Chạy lại (Node ≥22, pnpm, Docker Compose, shell POSIX)

Dùng **checkout sạch**, không đặt file dotenv ở apps/api hoặc apps/web, không xuất key/provider thật. Chỉ dùng data container dành riêng `kotoba-perftest`, với tmpfs nên dừng chúng sẽ huỷ dữ liệu giả. BFF (53100), API (53101), provider giả (53102), PostgreSQL (55439), Redis (56379) đều dùng loopback. Máy Docker tiến hành build bằng pnpm ở host:

```sh
pnpm install --frozen-lockfile
pnpm --filter @cnweb/api build
NEXT_TELEMETRY_DISABLED=1 pnpm --filter @cnweb/web build
node --test scripts/perf/measure.test.mjs
docker compose -f scripts/perf/compose.yaml up -d --wait
DATABASE_URL='postgresql://bench:bench_local@127.0.0.1:55439/kotoba_bench' pnpm --filter @cnweb/api db:migrate:deploy
# Khi checkout gồm API /extension/videos mới, đo cả 4 luồng:
node scripts/perf/run.mjs /tmp/kotoba-bench-001 --extension
# Khi đo bản main trước tích hợp: bỏ --extension.
node scripts/perf/summarize.mjs /tmp/kotoba-bench-001/raw.json
docker compose -f scripts/perf/compose.yaml down
```

Thư mục kết quả phải chưa tồn tại. Khi lặp toàn bộ phép đo, đóng và tạo lại *chính* stack thử này, không xoá dữ liệu hệ thống khác. Có thể thay Docker bằng hai tiến trình PostgreSQL 18 và Redis 7 theo đúng endpoint/tên user/DB ở trên. Lần đo được lưu ở đây dùng binary native vì máy cloud không có Docker. Redis phải trống, DB chỉ có migrations (runner từ chối ghi đè fixture). Báo cáo tách phần đã đo và phần không đo.

## Đường đi và ý nghĩa

- **Kho nội dung**: dùng cùng `/api/v1` với trình duyệt. GET chia đều 4 tuyến: series; trang đầu danh sách; tập thuộc một series; mở metadata + 64 cue của một tập. Dữ liệu giả, PostgreSQL/Prisma, bộ đệm cue trong Nest, Next.js production và HTTP đều thực. Các video/thumbnail chỉ là metadata: không hề tải YouTube. Kịch bản đại diện màn danh mục/phụ đề, không đo phát media.
- **Extension** (bật với `--extension`): cùng BFF nhưng GET một video có 64 cue đã được duyệt, xác minh title, source và dữ liệu bản dịch. 120 request đo + 6 warm-up/điểm/vòng.
- **Puku FAQ**: người dùng chưa đăng nhập hỏi cách nghe lại một câu. BFF + Nest trả câu FAQ thực và kiểm tra đúng nội dung. Nhánh này không gọi Gemini và không truy vấn DB để sinh câu trả lời.
- **Puku hội thoại có ngữ cảnh**: cookie phiên Auth.js được sinh cho học viên giả bằng secret chỉ tồn tại trong một lần chạy (không qua luồng đăng nhập Google); BFF ký assertion thật → Nest kiểm tra người học/cue → PostgreSQL → 2 hạn mức qua Redis → tra từ → dựng prompt → **HTTP stub chạy local chờ 150 ms**, kiểm tra dữ liệu tham chiếu rồi trả câu cố định. Không đo token/s, trí tuệ mô hình, độ trễ/giá/quota Gemini thật. Mọi fetch khác từ Nest bị từ chối trong riêng tiến trình benchmark; hết lượt quota ở bài kiểm riêng được coi là kết quả chức năng, không đếm vào lỗi của bảng tải.
- Mô hình **closed loop**: C=1/4/8 request đồng thời, không think time; request mới bắt đầu khi có phản hồi. 3 vòng xoay thứ tự C (1,4,8; 4,8,1; 8,1,4), sau warm-up riêng. 120 request đo/điểm/vòng cho kho và FAQ, 48 cho Puku mock; mỗi điểm còn có 6/6/4 warm-up loại khỏi thống kê. 128 tài khoản mô phỏng luân phiên cho chatbot, tối đa 4 lượt/tài khoản trong cả phiên; 1 tài khoản riêng test hạn mức. Không tắt/thay quota trong app. Phân vị riêng nhóm thành công tính theo nearest rank toàn bộ mẫu; RPS hữu ích = số HTTP 2xx đúng nội dung chia tổng thời gian các lượt đo ở điểm đó. Thời gian đo ở đầu client đến khi nhận, parse JSON và kiểm tra nội dung xong, gồm hàng chờ trong app; không có CDN, TLS công cộng hoặc cold start.
- Raw JSON ghi máy, runtime, định danh Git của API/web, cấu hình, kết quả từng request dạng [milliseconds, HTTP status, valid content, optional error], số lần stub nhận/trả, và thử quota. `p50` là trung vị; `p95`/`p99` là ngưỡng mà tương ứng 95%/99% request thành công không vượt. Cỡ mẫu và nhiễu của máy dùng chung hạn chế diễn giải đuôi p99. Với tải thực có nhịp đến độc lập, closed loop có thể đánh giá thấp latency khi hàng đợi tăng.
