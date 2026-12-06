"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, Beaker, BrainCircuit, CalendarClock, CheckCircle2, ChevronDown,
  CircleDot, FileClock, FlaskConical, Layers3, Play, Route,
  ShieldCheck, Sparkles, Target, Type,
} from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { DART_LAB_PROFILES, DartLabProfileId, runDartLabDecision } from "@/lib/dartLabDemo";

const formatDays = (value: number) => value < 10 ? value.toFixed(1) : Math.round(value).toString();
const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

export default function DartLabPage() {
  const [profileId, setProfileId] = useState<DartLabProfileId>("fragile");
  const [targetRecall, setTargetRecall] = useState(0.9);
  const [expertOpen, setExpertOpen] = useState(false);
  const profile = useMemo(() => DART_LAB_PROFILES.find((item) => item.id === profileId) ?? DART_LAB_PROFILES[0], [profileId]);
  const decision = useMemo(() => runDartLabDecision(profile, targetRecall), [profile, targetRecall]);

  return (
    <DashboardLayout>
      <main className="vt-shell min-h-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <section className="vt-status-warning flex items-start gap-3 rounded-2xl p-4" role="status">
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Sandbox kỹ thuật · chỉ dữ liệu mô phỏng</p>
              <p className="mt-1 text-sm leading-6">Kết quả bên dưới chạy bằng engine cố định trong mã nguồn. Đây không phải dữ liệu học sinh, kết quả nghiên cứu hay bằng chứng DART/CARTS tốt hơn phương pháp khác.</p>
            </div>
          </section>

          <section className="relative overflow-hidden rounded-[28px] border border-[#c8d8eb] bg-[#0f2447] px-6 py-8 text-white shadow-[0_24px_60px_rgba(15,36,71,0.18)] sm:px-8 lg:px-10">
            <div aria-hidden="true" className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl" />
            <div aria-hidden="true" className="absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-blue-500/25 blur-3xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.25fr_.75fr]">
              <div>
                <div className="mb-4 flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-emerald-400/15 px-3 py-1.5 text-emerald-200 ring-1 ring-emerald-300/30">DART demo đang chạy</span>
                  <span className="rounded-full bg-cyan-400/15 px-3 py-1.5 text-cyan-100 ring-1 ring-cyan-300/30">CARTS-Lite sandbox</span>
                  <span className="rounded-full bg-white/10 px-3 py-1.5 text-slate-200 ring-1 ring-white/20">Nghiên cứu: tắt</span>
                </div>
                <p className="text-sm font-bold uppercase tracking-[0.18em] text-cyan-200">DART / CARTS Workbench</p>
                <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">Nhìn thấy từng quyết định của lịch ôn, không chỉ đọc lý thuyết.</h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-slate-200 sm:text-lg">Chọn một hồ sơ mô phỏng rồi chạy cùng engine để xem hệ thống quyết định <strong className="text-white">khi nào ôn, ôn nội dung nào và dùng dạng bài gì</strong>.</p>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <a href="#workbench" className="vt-button min-h-12 justify-center gap-2 border-0 bg-cyan-300 px-5 text-[#0f2447] hover:bg-cyan-200"><Play aria-hidden="true" size={18} /> Mở workbench</a>
                  <Link href="/dashboard-new/teaching-review" className="vt-button min-h-12 justify-center gap-2 border border-white/30 bg-white/10 px-5 text-white hover:bg-white/15">Vào lượt ôn dạy học <ArrowRight aria-hidden="true" size={18} /></Link>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm sm:grid-cols-3 sm:gap-3">
                {[
                  { label: "WHEN", value: `${formatDays(decision.when.intervalDays)} ngày`, icon: CalendarClock },
                  { label: "WHAT", value: profile.word, icon: Target },
                  { label: "HOW", value: decision.how.taskLabel, icon: Type },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="min-w-0 rounded-xl bg-white/10 p-3 text-center">
                    <Icon aria-hidden="true" className="mx-auto h-5 w-5 text-cyan-200" />
                    <p className="mt-2 text-[11px] font-bold tracking-widest text-slate-300">{label}</p>
                    <p className="mt-1 break-words text-sm font-semibold text-white">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="workbench" aria-labelledby="workbench-title" className="grid gap-6 xl:grid-cols-[380px_1fr]">
            <aside className="vt-card h-fit p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-[#e8f0fb] p-2.5 text-[#304a84]"><Beaker aria-hidden="true" size={22} /></span>
                <div><p className="vt-kicker">Synthetic input</p><h2 id="workbench-title" className="mt-1 text-xl font-bold text-[#14243f]">Cấu hình một lượt ôn</h2></div>
              </div>
              <fieldset className="mt-6">
                <legend className="text-sm font-semibold text-[#31445f]">Hồ sơ từ mô phỏng</legend>
                <div className="mt-3 grid gap-2">
                  {DART_LAB_PROFILES.map((item) => {
                    const selected = item.id === profileId;
                    return (
                      <button key={item.id} type="button" aria-pressed={selected} onClick={() => setProfileId(item.id)} className={`min-h-16 rounded-xl border p-3 text-left transition-colors motion-reduce:transition-none ${selected ? "border-[#304a84] bg-[#edf4fb] ring-2 ring-[#304a84]/15" : "border-[#d9e3ee] bg-white hover:bg-[#f7fafc]"}`}>
                        <span className="flex items-center justify-between gap-3"><span className="font-semibold text-[#14243f]">{item.label}</span>{selected && <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-[#304a84]" />}</span>
                        <span className="mt-1 block text-xs leading-5 text-[#52647b]">{item.description}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="mt-6">
                <div className="flex items-center justify-between gap-4"><label htmlFor="target-recall" className="text-sm font-semibold text-[#31445f]">Mục tiêu còn nhớ</label><output htmlFor="target-recall" className="rounded-full bg-[#edf4fb] px-3 py-1 text-sm font-bold text-[#304a84]">{formatPercent(targetRecall)}</output></div>
                <input id="target-recall" type="range" min="0.75" max="0.95" step="0.05" value={targetRecall} onChange={(event) => setTargetRecall(Number(event.target.value))} className="mt-3 h-11 w-full accent-[#304a84]" />
                <p className="text-xs leading-5 text-[#66788f]">Mục tiêu cao hơn thường làm lịch ôn ngắn hơn.</p>
              </div>
              <p className="mt-6 rounded-xl bg-[#edf5ff] px-4 py-3 text-center text-xs font-semibold text-[#304a84]">Kết quả được tính lại khi bạn đổi hồ sơ hoặc mục tiêu; cùng đầu vào luôn cho cùng kết quả. Không ghi database.</p>
            </aside>

            <div className="space-y-5">
              <section className="vt-card overflow-hidden">
                <div className="border-b border-[#d9e3ee] bg-[#f8fbff] px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="vt-kicker">Decision receipt · {decision.policyVersion}</p><h2 className="mt-1 text-2xl font-bold text-[#14243f]">Ba quyết định đã được tách rõ</h2></div><span className="rounded-full bg-[#e8f7f2] px-3 py-1.5 text-xs font-semibold text-[#0f766e]">synthetic-demo-only</span></div>
                </div>
                <div className="grid divide-y divide-[#d9e3ee] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
                  <article className="p-5 sm:p-6"><div className="flex items-center gap-2 text-[#304a84]"><CalendarClock aria-hidden="true" size={20} /><span className="text-xs font-bold tracking-[0.18em]">WHEN</span></div><p className="mt-4 text-3xl font-bold text-[#14243f]">{formatDays(decision.when.intervalDays)} <span className="text-base font-medium text-[#52647b]">ngày</span></p><p className="mt-2 text-sm leading-6 text-[#52647b]">Half-life ước tính là {formatDays(decision.when.halfLifeDays)} ngày; mục tiêu còn nhớ {formatPercent(decision.when.targetRecall)} quyết định khoảng ôn hiển thị ở trên.</p></article>
                  <article className="p-5 sm:p-6"><div className="flex items-center gap-2 text-[#0e7490]"><Target aria-hidden="true" size={20} /><span className="text-xs font-bold tracking-[0.18em]">WHAT</span></div><p className="mt-4 text-2xl font-bold text-[#14243f]">{decision.what.word}</p><p className="text-sm font-medium text-[#0f766e]">{decision.what.meaning}</p><p className="mt-3 text-sm leading-6 text-[#52647b]">{decision.what.context}</p></article>
                  <article className="p-5 sm:p-6"><div className="flex items-center gap-2 text-[#7c3aed]"><Type aria-hidden="true" size={20} /><span className="text-xs font-bold tracking-[0.18em]">HOW</span></div><p className="mt-4 text-lg font-bold text-[#14243f]">{decision.how.taskLabel}</p><p className="mt-2 text-sm leading-6 text-[#52647b]">Kênh trình bày: văn bản · dạng bài d={decision.how.retrievalType}</p></article>
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <article className="vt-card p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-3"><span className="rounded-xl bg-[#e8f0fb] p-2.5 text-[#304a84]"><BrainCircuit aria-hidden="true" size={22} /></span><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Engine đang chạy</span></div>
                  <h3 className="mt-4 text-xl font-bold text-[#14243f]">DART fixed-weight demo</h3>
                  <p className="mt-2 text-sm leading-6 text-[#52647b]">Dùng trực tiếp hàm half-life và chọn độ khó trong <code className="rounded bg-[#edf4fb] px-1.5 py-0.5 text-xs">lib/dart.ts</code>. Trọng số hiện là cấu hình cố định, chưa fit từ dữ liệu nghiên cứu.</p>
                  <div className="mt-4 space-y-2 text-sm text-[#31445f]"><p className="flex gap-2"><CircleDot aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#304a84]" /> Half-life: {formatDays(decision.when.halfLifeDays)} ngày</p><p className="flex gap-2"><CircleDot aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#304a84]" /> Recall dự đoán tại lịch hiển thị: <output aria-live="polite">{formatPercent(decision.when.predictedRecall)}</output></p></div>
                </article>
                <article className="vt-card p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-3"><span className="rounded-xl bg-cyan-50 p-2.5 text-[#0e7490]"><Route aria-hidden="true" size={22} /></span><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Rule-based sandbox</span></div>
                  <h3 className="mt-4 text-xl font-bold text-[#14243f]">CARTS-Lite context choice</h3>
                      <p className="mt-2 text-sm leading-6 text-[#52647b]">Chạy thuật toán max-min context diversity thật để chọn ngữ cảnh ít trùng nhất; không gọi LLM, không dùng PPO và không tự nhận là CARTS đầy đủ.</p>
                  <div className="mt-4 rounded-xl border border-[#cce4ea] bg-[#f2fbfd] p-3 text-sm text-[#31445f]"><p className="font-semibold">Context: {decision.what.contextId}</p><p className="mt-1">Điểm đa dạng: {decision.what.diversityScore.toFixed(2)} · fallback: {decision.what.fallbackUsed ? "có" : "không"}</p></div>
                </article>
              </section>
            </div>
          </section>

          <section aria-labelledby="status-title" className="vt-card p-5 sm:p-6 lg:p-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="vt-kicker">Product status</p><h2 id="status-title" className="mt-1 text-2xl font-bold text-[#14243f]">Cái gì đã hoạt động, cái gì chưa?</h2></div><Link href="/dashboard-new/teaching-review" className="vt-button vt-button-secondary gap-2">Mở luồng dạy học <ArrowRight aria-hidden="true" size={17} /></Link></div>
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              {[
                { icon: CalendarClock, title: "DART timing demo", status: "Hoạt động", tone: "text-emerald-700 bg-emerald-50", body: "Tính half-life, lịch ôn và độ khó từ hồ sơ mô phỏng bằng engine TypeScript hiện có." },
                { icon: Layers3, title: "CARTS-Lite context", status: "Sandbox", tone: "text-amber-800 bg-amber-50", body: "Chọn ngữ cảnh đa dạng bằng quy tắc max-min; không gọi mô hình trả phí hay policy PPO." },
                { icon: FlaskConical, title: "Full CARTS / PPO", status: "Chưa bật", tone: "text-slate-700 bg-slate-100", body: "Cần policy được huấn luyện, đánh giá offline và phê duyệt thiết kế trước khi thử nghiệm." },
              ].map(({ icon: Icon, title, status, tone, body }) => (
                <article key={title} className="rounded-2xl border border-[#d9e3ee] bg-white p-5"><div className="flex items-start justify-between gap-3"><Icon aria-hidden="true" className="h-6 w-6 text-[#304a84]" /><span className={`rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{status}</span></div><h3 className="mt-4 font-bold text-[#14243f]">{title}</h3><p className="mt-2 text-sm leading-6 text-[#52647b]">{body}</p></article>
              ))}
            </div>
          </section>

          <section className="vt-card overflow-hidden">
            <button type="button" aria-expanded={expertOpen} aria-controls="expert-details" onClick={() => setExpertOpen((value) => !value)} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6">
              <span className="flex items-center gap-3 font-semibold text-[#14243f]"><FileClock aria-hidden="true" className="h-5 w-5 text-[#304a84]" /> Chi tiết kỹ thuật và giới hạn bằng chứng</span><ChevronDown aria-hidden="true" className={`h-5 w-5 text-[#52647b] transition-transform motion-reduce:transition-none ${expertOpen ? "rotate-180" : ""}`} />
            </button>
            {expertOpen && <div id="expert-details" className="grid gap-4 border-t border-[#d9e3ee] bg-[#f8fbff] p-5 text-sm leading-6 text-[#52647b] sm:grid-cols-2 sm:p-6"><div><h3 className="font-bold text-[#14243f]">DART</h3><p className="mt-2">Difficulty-Adaptive Retrieval Timing. Engine demo dùng HLR mở rộng với tham số độ khó α; HLR là trường hợp lồng khi α = 0. Đây không phải cấu hình nghiên cứu đã được phê duyệt và không chứng minh hiệu quả học tập.</p></div><div><h3 className="font-bold text-[#14243f]">CARTS</h3><p className="mt-2">Full CARTS với state encoder và PPO vẫn là hướng offline/bài sau. Sandbox hiện chỉ thực thi chọn ngữ cảnh đa dạng và dùng quyết định DART cho lịch ôn.</p></div></div>}
          </section>

          <section className="rounded-2xl border border-[#c8d8eb] bg-[linear-gradient(135deg,#edf4fb,#f2fbfd)] p-6 sm:flex sm:items-center sm:justify-between sm:gap-6 lg:p-8">
            <div><p className="vt-kicker">Bước tiếp theo</p><h2 className="mt-1 text-2xl font-bold text-[#14243f]">Dùng workbench để hiểu quyết định, rồi thực hành trong luồng dạy học.</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#52647b]">Lượt ôn dạy học có ownership và receipt riêng; sandbox này không ghi vào log nghiên cứu.</p></div>
            <Link href="/dashboard-new/teaching-review" className="vt-button vt-button-primary mt-5 min-h-12 shrink-0 justify-center gap-2 sm:mt-0">Bắt đầu một lượt ôn <Sparkles aria-hidden="true" size={18} /></Link>
          </section>
        </div>
      </main>
    </DashboardLayout>
  );
}
