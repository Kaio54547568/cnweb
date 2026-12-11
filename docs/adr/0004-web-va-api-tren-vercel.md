# 0004. Triển khai web và API bằng Vercel Services

- Trạng thái: Accepted
- Ngày: 2026-12-11

## Bối cảnh

Trang Kotoba trên Vercel cần NestJS để đọc danh mục và xử lý đăng nhập Google. PostgreSQL đã chạy trên Supabase và NestJS cần Redis cho rate limit và BullMQ.

## Quyết định

- Dùng một project Vercel với cấu hình ở root monorepo. Next.js nhận lưu lượng công khai và NestJS chạy trong container. Binding `BACKEND_URL` cho phép BFF gọi NestJS nội bộ theo từng deployment.
- Dùng PostgreSQL trên Supabase và Upstash Redis. API nhận `DATABASE_URL` từ môi trường Vercel và `REDIS_URL` do tích hợp Marketplace cấp.
- Giữ Google OAuth qua Auth.js. Production đặt `AUTH_URL` bằng origin công khai và đăng ký callback `/api/auth/callback/google` trong Google Cloud. Web và API dùng cùng `BACKEND_ASSERTION_KEY` của môi trường.

## Hệ quả

- Prisma migrations chạy qua tác vụ triển khai riêng. Production dùng các migration đã áp dụng trên Supabase.
- Worker BullMQ tiếp tục chạy như tiến trình riêng. Hai Vercel Services phục vụ các request web và API.
