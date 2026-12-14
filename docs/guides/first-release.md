# Ghi chú phát hành đầu tiên

**Đề xuất:** `v0.1.0-beta.1` · GitHub pre-release. Đây là bản nháp, chưa tạo tag hay phát hành.

## Kotoba Beta

- Học theo video với phụ đề Nhật–Việt, furigana và tra từ trong ngữ cảnh.
- Sổ tay từ/câu, flashcard lặp lại ngắt quãng và theo dõi tiến độ.
- Luyện JLPT và tài liệu chạy dự án trên máy.

[Thử Kotoba](https://kotoba-lilac.vercel.app/) · [Cài đặt trên máy](../../README.md#chạy-trên-máy)

## Trước khi phát hành

- Chốt phạm vi giấy phép mã nguồn với các bên có quyền, ghi công dữ liệu và rà nội dung bên thứ ba trước khi gắn tag. Không đính kèm đề thi, video hoặc dữ liệu không có quyền phân phối.
- Chọn đúng commit đã review trên `main`, kiểm tra CI và dùng chính SHA đó khi tạo release. Chỉ liệt kê các thay đổi thật sự có trong commit đã chọn.
- Nếu phát hành bản bao gồm PR #15, xác minh migration trên staging có dữ liệu đại diện, worker nhận và xử lý job thử, rồi kiểm thử đổi tài khoản trong cùng tab. Không ghi “đã lên production” chỉ vì Preview xanh.
