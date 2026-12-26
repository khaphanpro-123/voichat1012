import { LoginForm } from "@/components/auth/login-form";
import Link from "next/link";
import { BookOpen, CheckCircle2 } from "lucide-react";

export default function LoginPage() {
  return <main className="vt-page grid min-h-screen lg:grid-cols-[1fr_1fr]">
    <section className="flex min-w-0 items-center px-4 py-10 sm:px-8 lg:justify-center">
      <div className="min-w-0 w-full max-w-md">
        <Link href="/" className="mb-10 inline-flex min-h-11 items-center gap-3 rounded-lg text-[#14243f]">
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#304a84] text-white"><BookOpen size={22} /></span>
          <span className="text-xl font-bold">VietTalk</span>
        </Link>
        <div className="vt-card p-6 sm:p-8">
          <p className="vt-kicker">Chào mừng trở lại</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#14243f]">Đăng nhập</h1>
          <p className="vt-muted mb-7 mt-2">Tiếp tục bài học và xem từ cần ôn của bạn.</p>
          <LoginForm />
          <p className="vt-muted mt-7 border-t border-[#d9e3ee] pt-6 text-center text-sm">Chưa có tài khoản? <Link href="/auth/register" className="font-bold text-[#304a84] underline underline-offset-4">Đăng ký ngay</Link></p>
        </div>
        <p className="vt-muted mt-5 text-center text-xs">Dùng tài khoản cá nhân của bạn; không chia sẻ mật khẩu qua tin nhắn.</p>
      </div>
    </section>
    <aside className="hidden bg-[radial-gradient(circle_at_75%_20%,#268ca2,transparent_40%),linear-gradient(160deg,#14243f,#304a84)] px-12 py-16 text-white lg:flex lg:flex-col lg:justify-center">
      <div className="mx-auto max-w-lg">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#a8e8df]">Một nơi cho nhịp học mỗi ngày</p>
        <h2 className="mt-4 text-4xl font-bold leading-tight">Mở lại đúng việc bạn đang học.</h2>
        <p className="mt-5 text-lg leading-relaxed text-[#e0eaf4]">Từ luyện nói đến ôn từ vựng, mỗi bước đều rõ ràng và dễ tiếp tục.</p>
        <div className="mt-10 space-y-5">{["Mở không gian học trong vài thao tác", "Xem từ đến hạn ôn", "Theo dõi hoạt động của riêng bạn"].map((item) => <div key={item} className="flex items-center gap-3"><CheckCircle2 aria-hidden="true" className="text-[#9be5d8]" /><span>{item}</span></div>)}</div>
      </div>
    </aside>
  </main>;
}
