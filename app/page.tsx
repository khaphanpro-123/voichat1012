import Link from "next/link";
import { ArrowRight, BookOpen, ChartNoAxesColumn, Mic, ShieldCheck } from "lucide-react";
import { isPaidAiDisabled } from "@/lib/paidAiPolicy";

const paths = [
  { icon: Mic, title: "Luyện nói", detail: "Thực hành hội thoại và phát âm trong không gian học tập của bạn.", href: "/dashboard-new/chat", paid: true },
  { icon: BookOpen, title: "Ôn từ vựng", detail: "Xem từ đến hạn và tự đánh giá qua các dạng bài ngắn.", href: "/dashboard-new/teaching-review" },
  { icon: ChartNoAxesColumn, title: "Theo dõi tiến độ", detail: "Quay lại bài học và xem những gì bạn đã hoàn thành.", href: "/dashboard-new" },
];

export default function HomePage() {
  const visiblePaths = isPaidAiDisabled() ? paths.filter((path) => !path.paid) : paths;
  return <div className="vt-shell">
    <header className="border-b border-[#d9e3ee] bg-white/95">
      <nav aria-label="Điều hướng chính" className="mx-auto flex max-w-6xl flex-col items-stretch gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex min-h-11 items-center gap-3 rounded-lg font-bold text-[#14243f]">
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#304a84] text-white"><BookOpen size={22} /></span>
          <span className="text-xl tracking-tight">VietTalk</span>
        </Link>
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <Link href="#lo-trinh" className="hidden min-h-11 items-center justify-center rounded-xl border border-[#9daec2] bg-white px-4 font-bold text-[#14243f] sm:inline-flex">Khám phá</Link>
          <Link href="/auth/login" className="vt-button vt-button-secondary min-w-0 px-2 text-sm sm:px-4 sm:text-base">Đăng nhập</Link>
          <Link href="/auth/register" className="vt-button vt-button-primary min-w-0 px-2 text-sm sm:px-4 sm:text-base">Bắt đầu học</Link>
        </div>
      </nav>
    </header>

    <main>
      <section className="relative overflow-hidden border-b border-[#d9e3ee] bg-[radial-gradient(circle_at_80%_10%,#d7f3f3,transparent_35%),linear-gradient(145deg,#f7faff,#eaf1fa)]">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)]">
          <div className="min-w-0">
            <p className="vt-kicker mb-4">Không gian học tiếng Anh</p>
            <h1 className="vt-title max-w-3xl break-words text-4xl sm:text-5xl lg:text-6xl">Học đều mỗi ngày. <span className="text-[#0e7490]">Tiến bộ theo cách của bạn.</span></h1>
            <p className="vt-subtitle mt-6 max-w-2xl text-lg">Tích lũy từ vựng, ôn lại khi cần và theo dõi tiến độ. VietTalk giúp bạn tập trung vào một việc học rõ ràng ở mỗi lần mở ứng dụng.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/auth/register" className="vt-button vt-button-primary gap-2">Tạo tài khoản <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href="/auth/login" className="vt-button vt-button-secondary">Tôi đã có tài khoản</Link>
            </div>
            <p className="vt-muted mt-5 text-sm">Các tính năng nghiên cứu DART được giới thiệu riêng dưới dạng mô phỏng; không phải kết quả nghiên cứu.</p>
          </div>
          <div aria-label="Minh họa lộ trình học" className="vt-card relative min-w-0 space-y-4 p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="vt-kicker">Một buổi học gọn gàng</span><span className="rounded-full bg-[#e1f4ee] px-3 py-1 text-xs font-semibold text-[#047857]">Bắt đầu từ đây</span></div>
            {["Chọn hoạt động", "Luyện tập và tự đánh giá", "Xem lại tiến độ"].map((step, index) => <div key={step} className="flex items-center gap-4 rounded-xl border border-[#d9e3ee] bg-[#f8fbfe] p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e1e9f6] font-bold text-[#304a84]">0{index + 1}</span>
              <span className="font-semibold text-[#14243f]">{step}</span>
            </div>)}
            <p className="vt-muted text-sm">Đây là lộ trình minh họa, không phải dữ liệu học tập của người dùng.</p>
          </div>
        </div>
      </section>

      <section id="lo-trinh" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <p className="vt-kicker">Chọn điểm bắt đầu</p>
        <h2 className="vt-title mt-2 text-3xl">Học theo mục tiêu của bạn</h2>
        <p className="vt-muted mt-3 max-w-2xl">Mỗi hoạt động có đường vào riêng, để bạn nhanh chóng quay lại đúng việc đang học.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visiblePaths.map((path) => <article key={path.title} className="vt-card flex flex-col p-6">
          <path.icon aria-hidden="true" className="mb-5 text-[#0e7490]" size={30} />
          <h3 className="text-xl font-bold text-[#14243f]">{path.title}</h3>
          <p className="vt-muted mt-2 flex-1 leading-relaxed">{path.detail}</p>
          <Link href={path.href} className="mt-6 inline-flex min-h-11 items-center gap-2 self-start rounded-lg font-semibold text-[#304a84] hover:underline">Mở hoạt động <ArrowRight size={17} aria-hidden="true" /></Link>
        </article>)}</div>
      </section>

      <section className="border-y border-[#d9e3ee] bg-white"><div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3"><ShieldCheck aria-hidden="true" className="mt-1 shrink-0 text-[#047857]" /><div><h2 className="font-bold text-[#14243f]">Học tập và nghiên cứu là hai phạm vi khác nhau</h2><p className="vt-muted mt-1 text-sm">Hoạt động dạy học trên website không tự động trở thành dữ liệu nghiên cứu DART.</p></div></div>
        <Link href="/dashboard-new/dart-lab" className="vt-button vt-button-secondary shrink-0">Xem mô phỏng DART</Link>
      </div></section>
    </main>
    <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-8 text-sm text-[#52647b] sm:px-6"><span>© VietTalk · Học tiếng Anh theo nhịp của bạn</span><Link href="/auth/login" className="min-h-11 content-center font-semibold text-[#304a84] hover:underline">Đăng nhập</Link></footer>
  </div>;
}
