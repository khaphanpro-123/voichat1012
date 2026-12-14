import ClassroomLoginForm from "@/components/ClassroomLoginForm";

export default function ClassroomLoginPage() {
  return <main className="classroom-shell">
    <div className="classroom-narrow classroom-stack">
      <header>
        <p className="classroom-topline">VietTalk · Lớp học</p>
        <h1 className="classroom-title">Vào lớp tiếng Anh</h1>
        <p className="classroom-lead">Dùng mã lớp, mã tài khoản và khóa riêng giáo viên đã cấp.</p>
      </header>
      <section className="classroom-panel" aria-labelledby="login-heading">
        <h2 id="login-heading">Đăng nhập</h2>
        <p className="classroom-subtitle">Học sinh và giáo viên dùng tài khoản riêng.</p>
        <ol className="classroom-steps" aria-label="Các bước vào lớp">
          <li>Nhập mã lớp giáo viên đã gửi.</li>
          <li>Nhập mã tài khoản và khóa riêng của bạn.</li>
          <li>Chọn “Vào lớp” để xem bài được giao.</li>
        </ol>
        <hr className="classroom-divider" />
        <ClassroomLoginForm />
      </section>
      <p className="classroom-note">Chỉ phục vụ dạy học. Không nhập họ tên hoặc email của học sinh.</p>
    </div>
  </main>;
}
