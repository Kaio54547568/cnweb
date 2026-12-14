# API báo 500/503 dù bản deploy đã READY

Trạng thái Vercel chỉ xác nhận quá trình triển khai. Nếu trang chủ, Kho nội dung và Sổ tay cùng lỗi nhưng thống kê vẫn trả về, kiểm tra schema của **đúng database mà API đang dùng**. Danh sách tập, chi tiết, bộ lọc, câu đã lưu và từ có nguồn video đều kiểm tra duyệt phụ đề. Đếm số mục đã lưu thì không.

## Chẩn đoán chỉ đọc

Tại thư mục gốc, dùng kết nối đã cấu hình của môi trường cần kiểm tra. Không gửi URL database, token hoặc log chứa dữ liệu người học vào chat hay GitHub.

```sh
pnpm --filter @cnweb/api build
pnpm --filter @cnweb/api db:preflight
pnpm --filter @cnweb/api db:migrate:status
```

- `db:preflight` kiểm tra các cột cần thiết trong schema hiện hành, không đọc bản ghi của người dùng và không sửa database. Mã thoát khác 0 nếu thiếu cột hoặc kết nối lỗi. Đây không phải phép so sánh toàn bộ schema.
- Kiểm tra trực tiếp trên NestJS, **không qua BFF**: `GET /api/v1/health/live` xác nhận tiến trình sống; `GET /api/v1/health/ready` trả 503 khi không kết nối được hoặc thiếu cột. Log nội bộ `schema_not_ready` cho biết các cột thiếu.
- Nếu có lỗi, đối chiếu `X-Request-Id` với `request_error`. Prisma P2021/P2022 là thiếu bảng/cột; API trả 503, không chuyển tên cột, SQL hay chi tiết kết nối tới trình duyệt. Chỉ thấy `PrismaClientKnownRequestError` thì chưa đủ để kết luận thiếu migration.
- Thiếu `subtitle_revisions.approved_at` hoặc `approved_by`: kiểm tra `20261212000000_revision_approval`. Cũng kiểm tra các migration sau đó: `20261212010000_transcript_ingest_requester` và `20261213000000_review_idempotency`.

## Khôi phục khi xác nhận có migration chưa chạy

1. Đối chiếu tên môi trường, lịch sử migration, các thay đổi SQL và bản sao lưu có thể phục hồi. Nếu lịch sử báo đã áp dụng mà vẫn thiếu cột, dừng để đối chiếu schema thực tế, không ép đánh dấu đã chạy.
2. Thử trên staging có dữ liệu đại diện. Chỉ sau khi được duyệt, người vận hành chạy **một lần** `pnpm --filter @cnweb/api db:migrate:deploy` trên kết nối migration đúng đích. Lệnh áp dụng **tất cả** migration còn chờ. Không chạy trong request hay build Preview, không dùng reset/db push và không bỏ điều kiện duyệt để tránh lỗi.
3. Chạy lại cả hai kiểm tra trên, xác nhận readiness 200 và kiểm tra API: `GET /api/v1/series`, `/api/v1/episodes?page=1`, `/api/v1/episodes/filters`. Dùng tài khoản thử kiểm tra Sổ tay có nguồn video, mở một tập đã duyệt và xác nhận nháp chưa duyệt vẫn không hiện. Tải lại trang hoặc bấm **Thử lại**.
4. Nếu schema đã đúng mà API vẫn lỗi, tra mã lỗi và request ID hiện tại; kiểm tra cấu hình kết nối, quyền và trạng thái pool trước khi xử lý tiếp. Không chạy lại migration một cách phỏng đoán.
