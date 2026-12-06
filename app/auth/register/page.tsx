import { RegisterForm } from "@/components/auth/register-form";
import Link from "next/link";
import { BookOpen, CheckCircle2 } from "lucide-react";

const benefits = [
  "Lưu kho từ vựng của riêng bạn",
  "Mở bài ôn dạy học khi từ đến hạn",
  "Theo dõi tiến độ trong tài khoản cá nhân",
];

export default function RegisterPage() {
  return <main className="vt-page grid min-h-screen lg:grid-cols-[1fr_1fr]">
    <section className="flex min-w-0 items-center px-4 py-10 sm:px-8 lg:justify-center">
      <div className="min-w-0 w-full max-w-lg">
        <Link href="/" className="mb-8 inline-flex min-h-11 items-center gap-3 rounded-lg text-[#14243f]">
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#304a84] text-white"><BookOpen size={22} /></span>
          <span className="text-xl font-bold">VietTalk</span>
        </Link>
        <div className="vt-card p-6 sm:p-8">
          <p className="vt-kicker">Bắt đầu học</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#14243f]">Tạo tài khoản VietTalk</h1>
          <p className="vt-muted mb-7 mt-2">Tạo tài khoản cá nhân để lưu từ vựng và tiếp tục các hoạt động dạy học.</p>
          <RegisterForm />
          <p className="vt-muted mt-7 border-t border-[#d9e3ee] pt-6 text-center text-sm">Đã có tài khoản? <Link href="/auth/login" className="font-bold text-[#304a84] underline underline-offset-4">Đăng nhập</Link></p>
        </div>
        <p className="vt-muted mt-5 text-center text-xs">Không nhập thông tin nhạy cảm hoặc dữ liệu nghiên cứu vào hồ sơ tài khoản.</p>
      </div>
    </section>
    <aside className="hidden bg-[radial-gradient(circle_at_75%_20%,#268ca2,transparent_40%),linear-gradient(160deg,#14243f,#304a84)] px-12 py-16 text-white lg:flex lg:flex-col lg:justify-center">
      <div className="mx-auto max-w-lg">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#a8e8df]">Không gian học tiếng Anh</p>
        <h2 className="mt-4 text-4xl font-bold leading-tight">Từ mới, bài ôn và tiến độ ở cùng một nơi.</h2>
        <p className="mt-5 text-lg leading-relaxed text-[#e0eaf4]">VietTalk hỗ trợ hoạt động dạy học hiện có. Trang đăng ký không phải biểu mẫu tuyển người tham gia nghiên cứu.</p>
        <div className="mt-10 space-y-5">{benefits.map((item) => <div key={item} className="flex items-center gap-3"><CheckCircle2 aria-hidden="true" className="shrink-0 text-[#9be5d8]" /><span>{item}</span></div>)}</div>
      </div>
    </aside>
  </main>;
}
