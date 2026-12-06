"use client";

/**
 * DART Lab — Landing feature page (D-012, 2026-08-09).
 *
 * Engineering demo only: no participant data, no study results, no API call.
 *   1. DART là gì? tác dụng? cách dùng?
 *   2. Thực hành thế nào? bộ dữ liệu?
 *   3. Quản lý việc học? pivot ở đâu?
 *   4. Con số nghĩa gì với user?
 *   5. Kết luận trên UI?
 *   6. Tôi phải làm gì?
 *
 * Uses the shared VietTalk design system. Chi tiết thuật toán vào "Chế độ chuyên gia".
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardLayout from "@/components/DashboardLayout";

const C = {
  green: "#58cc02", greenDark: "#58a700", greenLight: "#d7ffb8",
  yellow: "#ffc800", yellowDark: "#e5a500", yellowLight: "#fff4d6",
  red: "#ff4b4b", redDark: "#ea2b2b", redLight: "#ffdfe0",
  blue: "#1cb0f6", blueDark: "#0a91d3", blueLight: "#ddf4ff",
  purple: "#ce82ff", purpleDark: "#a560e8", purpleLight: "#f4e4ff",
  grayText: "#4b4b4b", grayBorder: "#e5e5e5", grayLight: "#f7f7f7",
};

// Mascot Voi Con
function Mascot({ size = 120, mood = "happy" }: { size?: number; mood?: "happy" | "wave" | "think" | "cheer" }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 120 120" width={size} height={size} xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="78" rx="38" ry="34" fill={C.blue} />
      <ellipse cx="60" cy="82" rx="30" ry="26" fill="#67c6ff" />
      <circle cx="60" cy="48" r="30" fill={C.blue} />
      <ellipse cx="30" cy="46" rx="14" ry="18" fill={C.blueDark} />
      <ellipse cx="90" cy="46" rx="14" ry="18" fill={C.blueDark} />
      <ellipse cx="30" cy="46" rx="8" ry="12" fill="#ff9db8" />
      <ellipse cx="90" cy="46" rx="8" ry="12" fill="#ff9db8" />
      {mood === "wave" ? (
        <path d="M 55 60 Q 45 75, 55 85 Q 60 90, 70 82 Q 75 78, 72 72" fill="none" stroke={C.blue} strokeWidth="10" strokeLinecap="round" />
      ) : (
        <path d="M 55 60 Q 55 78, 62 84 Q 68 88, 68 78" fill="none" stroke={C.blue} strokeWidth="10" strokeLinecap="round" />
      )}
      <circle cx="48" cy="45" r="6" fill="white" />
      <circle cx="72" cy="45" r="6" fill="white" />
      <circle cx="49" cy="46" r="3" fill="#1a1a1a" />
      <circle cx="73" cy="46" r="3" fill="#1a1a1a" />
      <circle cx="50" cy="45" r="1" fill="white" />
      <circle cx="74" cy="45" r="1" fill="white" />
      {mood === "cheer" ? (
        <path d="M 54 58 Q 60 66, 66 58" fill="#ff9db8" stroke={C.grayText} strokeWidth="1.5" />
      ) : mood === "think" ? (
        <line x1="56" y1="60" x2="64" y2="60" stroke={C.grayText} strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M 56 58 Q 60 62, 64 58" fill="none" stroke={C.grayText} strokeWidth="2" strokeLinecap="round" />
      )}
      <circle cx="42" cy="54" r="4" fill="#ff9db8" opacity="0.5" />
      <circle cx="78" cy="54" r="4" fill="#ff9db8" opacity="0.5" />
    </svg>
  );
}

function BigCTA({ href, onClick, children, color = "green", size = "lg" }: any) {
  const variant = color === "white" || color === "yellow" ? "vt-button-secondary" : "vt-button-primary";
  const sz = size === "xl" ? "text-lg px-8 py-4" : size === "lg" ? "text-base px-6 py-3" : "text-sm px-5 py-2.5";
  const cls = `vt-button ${variant} ${sz} min-h-11 max-w-full text-center motion-reduce:transform-none motion-reduce:transition-none`;
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{children}</button>;
}

// Icons — simple SVG, no emoji
function IconLock({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>;
}
function IconClock({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
}
function IconTarget({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill={color}/></svg>;
}
function IconUpload({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>;
}
function IconPencil({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 4l5 5-11 11H4v-5z"/></svg>;
}
function IconBrain({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3a3 3 0 0 0-3 3v0a3 3 0 0 0-3 3v3a3 3 0 0 0 3 3v0a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v0a3 3 0 0 0 3-3V9a3 3 0 0 0-3-3v0a3 3 0 0 0-3-3z"/></svg>;
}
function IconFire({ color }: { color: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill={color} stroke={color} strokeWidth="1.5" strokeLinejoin="round"><path d="M12 2s4 4 4 8-2 6-4 6-4-2-4-6c0-2 2-4 2-4s-4 4-4 8a6 6 0 0 0 12 0c0-6-6-12-6-12z"/></svg>;
}

export default function DartLabPage() {
  const [expert, setExpert] = useState(false);
  const [demoResult, setDemoResult] = useState<null | { halfLife: number; nextTask: string; nextIn: number }>(null);
  const [demoRunCount, setDemoRunCount] = useState(0);

  // Very simple client-side "demo" — just formula-driven visualisation, no API call
  function runQuickDemo() {
    // Simulated feature vector for a fresh learner
    const theta = [1.2, -0.4, 0.3, 0.8, 0.5, 0.2];
    const x = [1, 0.4, 0.5, 0.5, 0.2, 0.5];
    const dot = theta.reduce((s, t, i) => s + t * x[i], 0);
    const halfLife = Math.pow(2, dot);
    const nextIn = halfLife * Math.log2(1 / 0.9);
    const tasks = ["Trắc nghiệm", "Điền chỗ trống", "Đặt câu", "Viết đoạn văn"];
    const d = halfLife < 2 ? 0 : halfLife < 7 ? 1 : halfLife < 30 ? 2 : 3;
    setDemoResult({ halfLife, nextTask: tasks[d], nextIn });
    setDemoRunCount((count) => count + 1);
  }

  useEffect(() => { runQuickDemo(); }, []);

  return (
    <DashboardLayout>
      <div className="vt-shell mx-auto max-w-5xl min-w-0 space-y-8 px-4 py-6 sm:p-8">

        <div role="status" className="vt-status-warning rounded-2xl p-4 font-semibold">
          Mô phỏng kỹ thuật — Các lịch ôn và con số trên trang này là ví dụ tạo sẵn, không phải dữ liệu học sinh hay kết quả nghiên cứu. Trang ôn từ dạy học có quy tắc thử nghiệm riêng và không tạo dữ liệu nghiên cứu.
        </div>

        {/* ── 1. HERO — DART là gì + tác dụng + CTA duy nhất ────────────────── */}
        <section className="vt-card overflow-hidden bg-[linear-gradient(135deg,#ffffff,#e8f3f6)] p-6 sm:p-8">
          <div className="flex flex-col md:flex-row items-center gap-6">
            <Mascot size={140} mood="wave" />
            <div className="flex-1 text-center md:text-left">
              <h1 className="vt-title text-3xl leading-tight md:text-4xl">
                Khám phá lịch ôn với <span className="text-[#0e7490]">DART</span>
              </h1>
              <p className="vt-subtitle mt-3 text-base md:text-lg">
                Xem ý tưởng chọn <b>từ cần ôn</b> và <b>thời điểm ôn</b> qua ví dụ mô phỏng.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center md:justify-start">
                <BigCTA href="/dashboard-new/teaching-review" color="blue" size="lg">
                  Thử ôn từ dạy học →
                </BigCTA>
                <BigCTA href="/dashboard-new/vocabulary" color="green" size="lg">
                  Mở kho từ vựng →
                </BigCTA>
                <BigCTA href="#demo" color="white" size="lg">
                  Thử demo trước
                </BigCTA>
              </div>
            </div>
          </div>
          <label className="mt-6 flex min-h-11 cursor-pointer items-center justify-center gap-3 text-sm text-[#52647b] md:justify-start">
            <input type="checkbox" checked={expert} onChange={(e) => setExpert(e.target.checked)}
                   className="h-5 w-5" />
            Hiện chi tiết kỹ thuật của mô phỏng
          </label>
        </section>

        {/* ── 2. WHAT — DART giúp bạn 3 việc ────────────────── */}
        <section>
          <div className="text-center mb-6">
            <h2 className="vt-title text-2xl">DART minh họa 3 quyết định</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {[
              { icon: <IconBrain color={C.blueDark} />, title: "Dự kiến lúc cần ôn",
                body: "Mô hình thử ước tính thời điểm ôn; hiệu quả học tập chưa được kiểm chứng ở đây.",
                color: C.blueLight, border: C.blue },
              { icon: <IconClock color={C.greenDark} />, title: "Ưu tiên giờ ôn",
                body: "Ý tưởng là giãn lịch cho từ đã thuộc và ưu tiên từ cần luyện thêm.",
                color: C.greenLight, border: C.green },
              { icon: <IconTarget color={C.yellowDark} />, title: "Bài vừa sức",
                body: "Bản mô phỏng minh họa nhiều dạng bài, từ trắc nghiệm đến viết câu.",
                color: C.yellowLight, border: C.yellow },
            ].map((c, i) => (
              <article key={i} className="vt-card p-5">
                <div className="mb-3">{c.icon}</div>
                <h3 className="text-lg font-bold text-[#14243f]">{c.title}</h3>
                <p className="mt-2 text-sm text-[#52647b]">{c.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ── 3. HOW TO USE — 3 bước ────────────────── */}
        <section>
          <div className="text-center mb-6">
            <h2 className="vt-title text-2xl">Dùng thế nào?</h2>
            <p className="vt-muted mt-1 text-sm">
              3 bước — không có bước 4.
            </p>
          </div>
          <div className="space-y-3">
            {[
              { n: 1, icon: <IconUpload color="white" />, iconBg: C.blue,
                title: "Thêm từ", body: "Upload tài liệu (PDF, ảnh) hoặc gõ tay. App tự trích từ mới." },
              { n: 2, icon: <IconPencil color="white" />, iconBg: C.yellow,
                title: "Làm bài", body: "Bạn có thể xem từ vựng và luyện tập hiện có; lịch DART trên trang này chỉ là mô phỏng." },
              { n: 3, icon: <IconBrain color="white" />, iconBg: C.green,
                title: "Xem ý tưởng DART", body: "Bản minh họa tính thử lịch ôn, không lưu kết quả học." },
            ].map((s, i) => (
              <article key={i} className="vt-card flex items-center gap-4 rounded-2xl p-4">
                <div className="flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center font-black text-xl"
                     style={{ background: s.iconBg, color: "white" }}>
                  {s.n}
                </div>
                <div className="flex-shrink-0">{s.icon}</div>
                <div className="flex-1">
                  <h3 className="text-base font-bold text-[#14243f]">{s.title}</h3>
                  <p className="mt-0.5 text-sm text-[#52647b]">{s.body}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ── 4. PRACTICE DEMO — thử với 1 từ ────────────────── */}
        <section id="demo" className="vt-card scroll-mt-6 bg-[#fffaf0] p-6">
          <div className="flex items-start gap-4 mb-4">
            <Mascot size={80} mood="think" />
            <div>
              <h2 className="vt-title text-xl">Ví dụ lịch ôn mô phỏng</h2>
              <p className="vt-muted mt-1 text-sm">
                Bấm để xem kết quả từ tham số giả định cố định; không dùng dữ liệu của bạn.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <BigCTA onClick={runQuickDemo} color="yellow" size="lg">Tính lại ví dụ</BigCTA>
          </div>
          <p role="status" aria-live="polite" className="sr-only">
            {demoResult && `Ví dụ mô phỏng lần ${demoRunCount}: ôn lại sau ${demoResult.nextIn.toFixed(1)} ngày; bài kế tiếp ${demoResult.nextTask}; nửa đời ghi nhớ ${demoResult.halfLife.toFixed(1)} ngày.`}
          </p>
          {demoResult && (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="vt-card rounded-2xl p-4 text-center">
                <div className="text-xs uppercase font-bold" style={{ color: C.blueDark }}>Ôn lại sau</div>
                <div className="text-3xl font-black mt-1" style={{ color: C.blueDark }}>
                  {demoResult.nextIn.toFixed(1)}<span className="text-base"> ngày</span>
                </div>
                <div className="text-xs mt-1" style={{ color: C.grayText, opacity: 0.7 }}>
                  Giá trị mô phỏng, không có lời nhắc thật
                </div>
              </div>
              <div className="vt-card rounded-2xl p-4 text-center">
                <div className="text-xs uppercase font-bold" style={{ color: C.yellowDark }}>Bài kế tiếp</div>
                <div className="text-lg font-black mt-2" style={{ color: C.yellowDark }}>
                  {demoResult.nextTask}
                </div>
                <div className="text-xs mt-1" style={{ color: C.grayText, opacity: 0.7 }}>
                  Dạng bài minh họa
                </div>
              </div>
              <div className="vt-card rounded-2xl p-4 text-center">
                <div className="text-xs uppercase font-bold" style={{ color: C.greenDark }}>Nhớ ~50% trong</div>
                <div className="text-3xl font-black mt-1" style={{ color: C.greenDark }}>
                  {demoResult.halfLife.toFixed(1)}<span className="text-base"> ngày</span>
                </div>
                <div className="text-xs mt-1" style={{ color: C.grayText, opacity: 0.7 }}>
                  Ước tính từ tham số giả định
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ── 5. DASHBOARD MOCKUP — quản lý học hằng ngày ────────────────── */}
        <section>
          <div className="text-center mb-6">
            <h2 className="vt-title text-2xl">
              Bản phác thảo giao diện
            </h2>
            <p className="vt-muted mt-1 text-sm">Mọi số liệu bên dưới đều mô phỏng, không phải tiến độ của bạn.</p>
          </div>
          <div className="vt-card rounded-3xl p-6">
            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl p-4 text-center" style={{ background: C.redLight, border: `2px solid ${C.red}` }}>
                <div className="text-xs uppercase font-bold" style={{ color: C.redDark }}>Đến hạn ôn</div>
                <div className="text-4xl font-black mt-1" style={{ color: C.redDark }}>12</div>
                <div className="text-xs" style={{ color: C.grayText, opacity: 0.7 }}>từ hôm nay</div>
              </div>
              <div className="rounded-2xl p-4 text-center flex flex-col items-center" style={{ background: C.yellowLight, border: `2px solid ${C.yellow}` }}>
                <IconFire color={C.yellowDark} />
                <div className="text-4xl font-black mt-1" style={{ color: C.yellowDark }}>7</div>
                <div className="text-xs" style={{ color: C.grayText, opacity: 0.7 }}>ngày liên tiếp</div>
              </div>
              <div className="rounded-2xl p-4 text-center" style={{ background: C.greenLight, border: `2px solid ${C.green}` }}>
                <div className="text-xs uppercase font-bold" style={{ color: C.greenDark }}>Đã thuộc</div>
                <div className="text-4xl font-black mt-1" style={{ color: C.greenDark }}>184</div>
                <div className="text-xs" style={{ color: C.grayText, opacity: 0.7 }}>từ tổng</div>
              </div>
            </div>
            <div className="mb-4 rounded-2xl bg-[#f4f7fa] p-4">
              <div className="text-xs font-bold uppercase mb-2" style={{ color: C.grayText, opacity: 0.7 }}>
                Kế hoạch tuần minh họa — dữ liệu mô phỏng
              </div>
              <div className="space-y-2">
                {[
                  { day: "T2", n: 12, color: C.red },
                  { day: "T3", n: 8, color: C.yellow },
                  { day: "T4", n: 15, color: C.red },
                  { day: "T5", n: 6, color: C.yellow },
                  { day: "T6", n: 10, color: C.yellow },
                  { day: "T7", n: 4, color: C.green },
                  { day: "CN", n: 7, color: C.yellow },
                ].map((d, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-8 text-xs font-bold" style={{ color: C.grayText }}>{d.day}</div>
                    <div className="flex-1 h-6 rounded-full overflow-hidden" style={{ background: "white", border: `1px solid ${C.grayBorder}` }}>
                      <div className="h-full flex items-center justify-end px-2" style={{ width: `${(d.n / 15) * 100}%`, background: d.color }}>
                        <span className="text-xs font-bold text-white">{d.n}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="text-center">
              <BigCTA href="/dashboard-new/vocabulary" color="green" size="lg">
                Mở kho từ vựng →
              </BigCTA>
            </div>
          </div>
        </section>

        {/* ── 6. WHAT NUMBERS MEAN FOR YOU ────────────────── */}
        <section>
          <div className="text-center mb-6">
            <h2 className="vt-title text-2xl">Con số nào cần nhìn?</h2>
            <p className="vt-muted mt-1 text-sm">
              Ba chỉ số minh họa, không lấy từ tài khoản của bạn.
            </p>
          </div>
          <div className="space-y-3">
            {[
              { label: "Đến hạn hôm nay", meaning: "Ví dụ số từ đến hạn ôn trong một giao diện dự kiến.", color: C.red, badge: "12" },
              { label: "Streak (chuỗi ngày)", meaning: "Ví dụ số ngày liên tiếp đã luyện tập.", color: C.yellow, badge: "7" },
              { label: "Đã thuộc", meaning: "Ví dụ số từ đã được đánh dấu thuộc; không phải kết quả nghiên cứu.", color: C.green, badge: "184" },
            ].map((m, i) => (
              <article key={i} className="vt-card flex items-center gap-4 rounded-2xl p-4">
                <div className="rounded-full w-14 h-14 flex items-center justify-center text-xl font-black text-white flex-shrink-0"
                     style={{ background: m.color }}>
                  {m.badge}
                </div>
                <div className="flex-1">
                  <h3 className="font-bold text-[#14243f]">{m.label}</h3>
                  <p className="mt-0.5 text-sm text-[#52647b]">{m.meaning}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="vt-muted mt-4 text-center text-sm">
            Các chỉ số này chưa được nối với dữ liệu DART thực tế.
          </div>
        </section>

        {/* ── 7. FINAL CTA ────────────────── */}
        <section className="vt-card bg-[linear-gradient(135deg,#edf8f4,#edf4fb)] p-8 text-center">
          <Mascot size={100} mood="cheer" />
          <h2 className="vt-title mt-3 text-2xl">Sẵn sàng ôn từ?</h2>
          <p className="vt-muted mt-2 text-sm">Trang này chỉ giới thiệu ý tưởng DART; nút dưới mở kho từ vựng và bài luyện tập hiện có.</p>
          <div className="mt-6">
            <BigCTA href="/dashboard-new/vocabulary" color="green" size="xl">
              Mở kho từ vựng →
            </BigCTA>
          </div>
        </section>

        {/* ── Expert mode extras ────────────────── */}
        {expert && (
          <section className="vt-card rounded-2xl bg-[#f7f4fb] p-5">
            <h2 className="mb-2 text-sm font-bold text-[#5f4b8b]">Chi tiết kỹ thuật của mô phỏng</h2>
            <ul className="space-y-1 text-xs text-[#52647b]">
              <li>• DART = <b>Difficulty-Adaptive Retrieval Timing</b> — prototype mở rộng HLR (Settles &amp; Meeder 2016) bằng tham số α cho độ khó retrieval.</li>
              <li>• Bản demo dùng một feature vector 6 chiều cố định: [bias, CEFR, tần suất từ, độ chính xác giả định, số lần ôn giả định, điểm tổng hợp giả định]. Đây không phải cấu hình nghiên cứu đã được phê duyệt.</li>
              <li>• Công thức: h = 2<sup>θ·x</sup> · exp(α · φ(d)); φ ∈ {"{0, 0.33, 0.66, 1.0}"} cho 4 dạng retrieval.</li>
              <li>• Kế hoạch nghiên cứu dự kiến so sánh SM-2 / HLR / DART; chưa có tuyển người tham gia hay kết quả được xác minh tại đây.</li>
              <li>• Phương pháp phân tích dự kiến cần được thẩm định trước khi thu thập dữ liệu nghiên cứu.</li>
            </ul>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
