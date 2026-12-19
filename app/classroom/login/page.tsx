import ClassroomLoginForm from "@/components/ClassroomLoginForm";

export default function ClassroomLoginPage() {
  return <main className="classroom-shell">
    <div className="classroom-narrow classroom-stack">
      <header>
        <p className="classroom-topline">VietTalk · Lớp học</p>
        <h1 className="classroom-title">Vào lớp tiếng Anh</h1>
        <p className="classroom-lead">Dùng phiếu đăng nhập giáo viên đã cấp. Các em nhỏ có thể nhờ giáo viên hoặc người lớn phụ trách giúp nhập mã và khóa riêng.</p>
      </header>
      <section className="classroom-panel" aria-labelledby="login-heading">
        <h2 id="login-heading">Đăng nhập</h2>
        <p className="classroom-subtitle">Học sinh và giáo viên dùng tài khoản riêng.</p>
        <ol className="classroom-steps" aria-label="Các bước vào lớp">
          <li>Nhập mã lớp giáo viên đã gửi.</li>
          <li>Nhập mã tài khoản và khóa riêng của bạn.</li>
          <li>Chọn “Vào lớp”, mở một bài rồi chạm vào đáp án em chọn.</li>
        </ol>
        <hr className="classroom-divider" />
        <ClassroomLoginForm />
      </section>
      <section className="classroom-panel classroom-stack" aria-labelledby="classroom-data-heading">
        <h2 id="classroom-data-heading">Dữ liệu khi học trên website</h2>
        <p>Website dùng mã lớp và mã tài khoản do giáo viên cấp. Không nhập họ tên hoặc email của học sinh. Khóa riêng được lưu dưới dạng mã băm.</p>
        <p>Khi làm bài, cơ sở dữ liệu lớp học lưu bài được giao, điểm, tổng số câu và thời điểm nộp. Giáo viên xem mã học sinh và điểm của lớp; học sinh chỉ xem bài và điểm của mình. Cơ sở dữ liệu lớp học không lưu lựa chọn cho từng câu.</p>
        <p>Dữ liệu được giữ đến khi giáo viên chủ động đóng lớp và xóa, không tự hết hạn. Nút xóa sẽ xóa mã học sinh và bài làm của cả lớp; bài học, tài khoản giáo viên và dấu vết xác minh việc xóa vẫn được giữ. Bản JSON giáo viên đã tải xuống không bị nút này xóa. Nếu có yêu cầu về dữ liệu, hãy liên hệ trực tiếp giáo viên phụ trách.</p>
        <p className="classroom-note">Dữ liệu ở đây chỉ phục vụ dạy học. Việc dùng cho nghiên cứu cần quy trình và quyền cho phép riêng.</p>
      </section>
    </div>
  </main>;
}
