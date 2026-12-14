import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Quyền riêng tư | Kotoba' };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="kotoba-glass rounded-[28px] space-y-6 p-6 sm:p-8 text-fg">
        <Link
          href="/"
          className="kotoba-glass-control kotoba-glass-button inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold text-fg no-underline"
        >
          ← Về trang chủ Kotoba
        </Link>
        <h1 className="md-headline-medium md-em text-ink">Quyền riêng tư</h1>

        <section className="space-y-2">
          <h2 className="md-title-large md-em text-ink">Đăng nhập bằng Google</h2>
          <p className="leading-relaxed">
            Kotoba dùng Google để xác thực tài khoản. Khi bạn đăng nhập, Google cung cấp mã định danh,
            địa chỉ email và thông tin hồ sơ cơ bản để xác thực và hiển thị phiên đăng nhập. Kotoba lưu
            mã định danh Google để liên kết tài khoản và dùng cookie để duy trì phiên trên trình duyệt.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="md-title-large md-em text-ink">Dữ liệu học tập</h2>
          <p className="leading-relaxed">
            Hồ sơ học tập, câu và từ đã lưu, vị trí xem, thẻ ôn tập và kết quả luyện thi được lưu theo
            tài khoản để bạn có thể học tiếp trên các thiết bị. Website chạy trên Vercel và cơ sở dữ
            liệu ứng dụng nằm trên Supabase. Video được phát qua trình phát nhúng của YouTube.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="md-title-large md-em text-ink">Trợ lý Puku</h2>
          <p className="leading-relaxed">
            Khi bạn gửi câu hỏi cho Puku AI, Kotoba chuyển câu hỏi, các lượt gần đây và từ hoặc
            câu phụ đề bạn chọn đến Google Gemini để tạo câu trả lời. Khi bạn hỏi về video, Puku
            có thể gửi thêm tiêu đề và tóm tắt từ Kho nội dung. Hội thoại được giữ trong giao
            diện đang mở và sẽ mất khi tải lại trang.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="md-title-large md-em text-ink">Xóa tài khoản</h2>
          <p className="leading-relaxed">
            Sau khi đăng nhập, vào Hồ sơ và chọn Xóa tài khoản để gỡ liên kết Google và xóa hồ sơ,
            Sổ tay, tiến độ xem và dữ liệu ôn tập. Kotoba giữ mã tài khoản đã vô hiệu hóa để bảo toàn
            tham chiếu của các bản biên tập cũ.
          </p>
          <p className="leading-relaxed">Bạn có thể gửi câu hỏi tới email hỗ trợ hiển thị trên màn hình đăng nhập Google của Kotoba.</p>
        </section>
      </div>
    </main>
  );
}
