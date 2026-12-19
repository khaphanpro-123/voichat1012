import type { ReactNode } from "react";

export default function DemoProtocolLayout({ children }: { children: ReactNode }) {
  return <>{children}{process.env.VERCEL_ENV === "preview" && <aside className="classroom-shell" aria-labelledby="proposed-protocol-heading">
    <section className="classroom-container classroom-panel classroom-stack">
      <p className="classroom-topline">Đề xuất · chưa bật thu thập nghiên cứu</p>
      <h2 id="proposed-protocol-heading" className="text-xl font-bold">Phác thảo nghiên cứu từ vựng · lớp 2–4 · 15 tuần</h2>
      <p>Đề xuất đã chọn: cùng từ vựng đích tiếng Anh, mỗi học sinh trải nghiệm cả hỗ trợ bằng tiếng Việt và hỗ trợ bằng tiếng Anh. Thứ tự và bộ từ đối trọng còn phải chốt trước khi đóng băng thiết kế; chưa cấp phân bổ cho học sinh.</p>
      <ul className="list-disc pl-5 space-y-2">
        <li>Mỗi lượt dự kiến liên kết một quyết định với một phản hồi: từ/nghĩa/ngữ cảnh, dạng bài, cách trình bày, lịch ôn và dạng bài đã hoàn tất trước đó.</li>
        <li>Điểm bài lớp học hiện tại chỉ phục vụ dạy học; chưa tự chuyển thành bản ghi nghiên cứu DART/CARTS.</li>
        <li>Chưa có đường thu thập trực tiếp. Cần hồ sơ được xác minh, thiết kế phân nhóm, phép đo, môi trường dữ liệu riêng và kiểm thử lưu/chống lặp trước khi kích hoạt.</li>
      </ul>
      <p className="classroom-note">Các thao tác trên trang này dùng dữ liệu giả trong bộ nhớ trình duyệt, không tuyển người tham gia hoặc gửi đáp án nghiên cứu.</p>
    </section>
  </aside>}</>;
}
