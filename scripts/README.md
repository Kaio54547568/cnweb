# scripts

Script tiện ích chạy từ root (setup, seed dữ liệu, kiểm tra…). Mỗi script có comment đầu file nói rõ mục đích và cách chạy. Script gắn chặt với một app thì để trong app đó.

## Chạy bản local trên Windows

Tại thư mục gốc, chạy `pnpm local` hoặc `node scripts/local.mjs` rồi mở [Kotoba](http://localhost:3000). Nếu đã chạy, lệnh giữ nguyên phiên hiện tại. Khi sửa API, dừng phiên, chạy `pnpm --filter @cnweb/api build` rồi khởi động lại.

Lệnh dùng môi trường đã chuẩn bị trên máy Windows này. Nó khởi động Docker Desktop, hai container riêng, API trên 127.0.0.1 cổng 3001, worker và Next.js trên localhost cổng 3000. Nó không khôi phục dữ liệu, nhập thêm tập hay chạy migration khi khởi động.

- Container `cnweb-dev-db` mở cổng 55432 trên loopback, dùng database `cnweb_local` và user `cnweb`. Mật khẩu riêng được mã hóa bằng Windows DPAPI tại `%LOCALAPPDATA%\cnweb\dev\db.dpapi`, chỉ dùng với tài khoản Windows đã thiết lập. Redis dùng container `cnweb-dev-redis` cổng 6380. Tránh chạy đồng thời Redis của Docker Compose mặc định vì trùng cổng.
- Cần Node.js 22 trở lên, pnpm, Docker Desktop, dependencies đã cài, API đã build và Python có các gói trong `apps/api/nlp/requirements.txt`. Launcher tìm Python ở `apps/api/.venv` rồi `backend/.venv`. Máy mới làm theo [hướng dẫn chung](../README.md#chạy-local).
- Khi chạy ở chế độ khách, web gửi yêu cầu đọc danh mục, bộ lọc, từ khóa tìm kiếm và chi tiết tập đến Kotoba công khai. Cookie và thông tin xác thực local không được gửi theo. Dùng `node scripts/local.mjs --offline-catalog` để chỉ xem danh mục local. JLPT vẫn dùng [cơ chế tải riêng](../docs/guides/jlpt-past-papers.md).
- Tra từ, đăng nhập, CMS và các thao tác ghi dùng API local. Khi đăng nhập, danh mục chuyển về local để ID tập khớp với sổ tay và tiến độ. Google OAuth yêu cầu [cấu hình riêng](../apps/web/README.md#chạy-cục-bộ). Khóa phiên và khóa ký giữa web và API được sinh mới mỗi lần khởi động nên cần đăng nhập lại.
- Chạy `pnpm local:check` khi web đang mở ở chế độ mặc định để kiểm tra API, dữ liệu khách, từ điển, JLPT và quyền truy cập. Các kiểm tra cần Internet. Có thể kiểm tra riêng logic chọn nguồn bằng `node --experimental-strip-types --test scripts/local-catalog.test.mjs` trên Node.js 22.6 trở lên.
- Dừng bằng Ctrl+C trong terminal chạy launcher hoặc `node scripts/local.mjs --stop` từ terminal khác. Đợi các tiến trình dừng trước khi chạy lại. Để giải phóng tài nguyên Docker, dùng `docker stop cnweb-dev-db cnweb-dev-redis`. Volume dữ liệu được giữ lại.
