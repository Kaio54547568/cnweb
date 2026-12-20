# Kotoba: đo thực tế API và Puku (local)

**Bản tích hợp ngày 18/12/2026.** 3.672 / 3.672 yêu cầu đo đã trả đúng nội dung. Bảng thể hiện riêng mức **8 request đồng thời** qua Next.js BFF → Nest → PostgreSQL/Redis; mỗi kịch bản chạy độc lập, không cộng các RPS.

| Luồng | Mức đồng thời | Đúng/tổng | RPS | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Kho nội dung (4 tuyến) | 8 | 360/360 | 269,60 | 27,40 | 47,78 | 61,25 |
| Extension (64 cue/video) | 8 | 360/360 | 195,26 | 36,45 | 65,41 | 80,08 |
| Puku – FAQ | 8 | 360/360 | 341,87 | 21,68 | 31,67 | 76,96 |
| Puku theo ngữ cảnh (AI giả 150 ms) | 8 | 144/144 | 39,91 | 196,74 | 232,03 | 239,95 |

*Phạm vi:* 8 series, 64 tập, 4.096 cue giả. Chạy 3 vòng ở 1, 4, 8 request đồng thời, kiểm tra JSON thật; có PostgreSQL/Redis đầy đủ, không chạy trên production. Puku kiểm quyền, dựng prompt và tra ngữ cảnh thật nhưng **Gemini được thay bằng HTTP stub trễ 150 ms**. Trong bài riêng, một tài khoản nhận 6 lượt đạt, lượt thứ 7 trong phút trả 429. Không suy ra số người dùng tối đa hay thời gian Gemini thật.

**Lời nói gợi ý (25 giây):** “Nhóm em dùng đúng đường gọi từ ứng dụng qua BFF. Ở 8 yêu cầu đang xử lý đồng thời, 95% lượt lấy bản phụ đề cho extension xong trong khoảng 65 mili giây. FAQ phản hồi khoảng 32 mili giây ở p95. Khi Puku phải tra ngữ cảnh và chờ nhà cung cấp giả lập 150 mili giây, p95 tăng lên 232 mili giây. Bài thử tách phần xử lý của hệ thống khỏi độ trễ Gemini thật và không khẳng định sức chứa của production.”
