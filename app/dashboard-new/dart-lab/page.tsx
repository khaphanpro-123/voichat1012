"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, CalendarClock, CheckCircle2, ChevronDown, FileText,
  FlaskConical, Layers3, ShieldCheck, Target, Type,
} from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { DART_LAB_PROFILES, type DartLabProfileId, runDartLabDecision } from "@/lib/dartLabDemo";

const formatDays = (value: number) => value < 10 ? value.toFixed(1) : Math.round(value).toString();
const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

export default function DartLabPage() {
  const [profileId, setProfileId] = useState<DartLabProfileId>("fragile");
  const [targetRecall, setTargetRecall] = useState(0.9);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const profile = useMemo(() => DART_LAB_PROFILES.find((item) => item.id === profileId) ?? DART_LAB_PROFILES[0], [profileId]);
  const decision = useMemo(() => runDartLabDecision(profile, targetRecall), [profile, targetRecall]);

  return (
    <DashboardLayout>
      <div className="vt-page min-h-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
          <header className="rounded-2xl bg-[#0f2447] px-5 py-6 text-white sm:px-8 sm:py-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-200">DART / CARTS Workbench</p>
            <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">Thử ba quyết định của một lượt ôn</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200 sm:text-base">
              Chọn hồ sơ từ mô phỏng và mục tiêu còn nhớ. Hồ sơ đặt sẵn từ mẫu; bản minh họa tính <strong className="text-white">khi nào ôn, chọn ngữ cảnh nào và gợi ý dạng bài gì</strong>.
            </p>
          </header>

          <aside className="vt-status-warning flex items-start gap-3" aria-label="Giới hạn bằng chứng">
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <p><strong>Chỉ dữ liệu mô phỏng.</strong> Các giá trị được tính bằng hệ số cố định trong mã nguồn; không phải dữ liệu học sinh, kết quả nghiên cứu hay bằng chứng DART/CARTS tốt hơn phương pháp khác. Trang này không ghi database.</p>
          </aside>

          <div id="workbench" className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
            <section aria-labelledby="controls-title" className="vt-card p-5 sm:p-6">
              <p className="vt-kicker">Bước 1 · Chọn đầu vào</p>
              <h2 id="controls-title" className="mt-2 text-xl font-bold text-[#14243f]">Cấu hình lượt ôn</h2>
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-[#31445f]">Hồ sơ từ mô phỏng</legend>
                <div className="mt-3 grid gap-2">
                  {DART_LAB_PROFILES.map((item) => {
                    const selected = item.id === profileId;
                    return (
                      <button key={item.id} type="button" aria-pressed={selected} onClick={() => setProfileId(item.id)}
                        className={`min-h-14 w-full rounded-xl border p-3 text-left transition-colors motion-reduce:transition-none ${selected ? "border-[#304a84] bg-[#edf4fb] ring-2 ring-[#304a84]/15" : "border-[#d9e3ee] bg-white hover:bg-[#f7fafc]"}`}>
                        <span className="flex items-center justify-between gap-3"><span className="font-semibold text-[#14243f]">{item.label}</span>{selected && <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-[#304a84]" />}</span>
                        <span className="mt-1 block text-xs leading-5 text-[#52647b]">{item.description}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="mt-5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="target-recall" className="text-sm font-semibold text-[#31445f]">Mục tiêu còn nhớ</label>
                  <output htmlFor="target-recall" className="rounded-full bg-[#edf4fb] px-3 py-1 text-sm font-bold text-[#304a84]">{formatPercent(targetRecall)}</output>
                </div>
                <input id="target-recall" type="range" min="0.75" max="0.95" step="0.05" value={targetRecall}
                  aria-describedby="target-recall-help" onChange={(event) => setTargetRecall(Number(event.target.value))}
                  className="mt-3 h-11 w-full accent-[#304a84]" />
                <p id="target-recall-help" className="text-xs leading-5 text-[#52647b]">Dùng phím mũi tên để đổi từng 5%. Mục tiêu cao hơn thường cho lịch ôn ngắn hơn.</p>
              </div>
            </section>

            <section aria-labelledby="result-title" className="vt-card min-w-0 overflow-hidden">
              <div className="border-b border-[#d9e3ee] bg-[#f8fbff] px-5 py-5 sm:px-6">
                <p className="vt-kicker">Bước 2 · Kết quả minh họa</p>
                <h2 id="result-title" className="mt-1 text-xl font-bold text-[#14243f] sm:text-2xl">Quyết định tính trên trình duyệt</h2>
                <p className="mt-1 text-sm leading-6 text-[#52647b]">Cùng đầu vào luôn cho cùng kết quả; các lựa chọn trong workbench không được gửi lên máy chủ.</p>
              </div>
              <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                Hồ sơ {profile.label}. Ôn sau {formatDays(decision.when.intervalDays)} ngày; từ {decision.what.word}; dạng bài {decision.how.taskLabel}.
              </p>
              <div className="grid min-w-0 gap-4 p-4 sm:p-6 2xl:grid-cols-2">
                <article className="min-w-0 rounded-xl border border-[#d9e3ee] bg-white p-5">
                  <div className="flex items-center gap-2 text-[#304a84]"><CalendarClock aria-hidden="true" size={20} /><h3 className="text-sm font-bold">WHEN · Khi nào ôn?</h3></div>
                  <p className="mt-4 text-3xl font-bold text-[#14243f]">{formatDays(decision.when.intervalDays)} <span className="text-base font-medium text-[#52647b]">ngày nữa</span></p>
                  <p className="mt-3 text-sm leading-6 text-[#52647b]">Với mục tiêu còn nhớ {formatPercent(decision.when.targetRecall)}, mô hình ước tính half-life {formatDays(decision.when.halfLifeDays)} ngày.</p>
                </article>
                <article className="min-w-0 rounded-xl border border-[#d9e3ee] bg-white p-5">
                  <div className="flex items-center gap-2 text-[#0e7490]"><Target aria-hidden="true" size={20} /><h3 className="text-sm font-bold">WHAT · Từ mẫu và ngữ cảnh</h3></div>
                  <p className="mt-4 text-2xl font-bold text-[#14243f]">{decision.what.word}</p>
                  <p className="text-sm font-semibold text-[#047857]">{decision.what.meaning} · từ cố định theo hồ sơ</p>
                  <p className="mt-3 break-words text-sm leading-6 text-[#52647b]">Ngữ cảnh: {decision.what.context}</p>
                </article>
                <article className="min-w-0 rounded-xl border border-[#d9e3ee] bg-[#f8fbff] p-5 2xl:col-span-2">
                  <div className="flex items-center gap-2 text-[#304a84]"><Type aria-hidden="true" size={20} /><h3 className="text-sm font-bold">HOW · Làm bài thế nào?</h3></div>
                  <p className="mt-4 text-lg font-bold text-[#14243f]">{decision.how.taskLabel}</p>
                  <p className="mt-1 text-sm text-[#52647b]">Trình bày bằng văn bản</p>
                  <div className="mt-4 rounded-xl border border-[#c8d8eb] bg-white p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#304a84]">Ví dụ yêu cầu học tập</p>
                    <p className="mt-2 break-words text-sm leading-6 text-[#14243f]">{decision.how.prompt}</p>
                  </div>
                </article>
              </div>
            </section>
          </div>

          <section className="vt-card overflow-hidden">
            <button type="button" aria-expanded={detailsOpen} aria-controls="dart-lab-details" onClick={() => setDetailsOpen((open) => !open)}
              className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6">
              <span className="flex items-center gap-3 font-semibold text-[#14243f]"><FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-[#304a84]" /> Cách tính và giới hạn của bản mô phỏng</span>
              <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-[#52647b] transition-transform motion-reduce:transition-none ${detailsOpen ? "rotate-180" : ""}`} />
            </button>
            {detailsOpen && <div id="dart-lab-details" className="grid gap-5 border-t border-[#d9e3ee] bg-[#f8fbff] p-5 sm:p-6 lg:grid-cols-2">
              <div><div className="flex items-center gap-2 text-[#304a84]"><FlaskConical aria-hidden="true" size={19} /><h3 className="font-bold">DART: lịch ôn mẫu</h3></div><p className="mt-2 text-sm leading-6 text-[#52647b]">DART là Difficulty-Adaptive Retrieval Timing. Bản mô phỏng tính half-life, độ khó và khoảng ôn bằng trọng số cố định trong mã nguồn; chưa fit từ dữ liệu nghiên cứu. HLR là trường hợp lồng khi α = 0. Recall dự đoán tại khoảng ôn hiển thị: {formatPercent(decision.when.predictedRecall)}. Đây không phải cấu hình nghiên cứu đã được phê duyệt.</p></div>
              <div><div className="flex items-center gap-2 text-[#0e7490]"><Layers3 aria-hidden="true" size={19} /><h3 className="font-bold">CARTS-Lite: chọn ngữ cảnh mẫu</h3></div><p className="mt-2 text-sm leading-6 text-[#52647b]">Quy tắc max-min chọn ngữ cảnh đa dạng hơn trong bộ câu mô phỏng. Không gọi LLM, không dùng PPO. Full CARTS với state encoder/PPO chưa bật.</p></div>
              <p className="text-xs leading-5 text-[#52647b] lg:col-span-2">Phiên bản quy tắc: {decision.policyVersion}. Context: {decision.what.contextId}; điểm đa dạng {decision.what.diversityScore.toFixed(2)}; fallback: {decision.what.fallbackUsed ? "có" : "không"}. Đây là demo kỹ thuật, không phải đánh giá hiệu quả học tập.</p>
            </div>}
          </section>

          <section className="flex flex-col gap-4 rounded-2xl border border-[#c8d8eb] bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div><h2 className="text-lg font-bold text-[#14243f]">Muốn thử một lượt ôn dạy học?</h2><p className="mt-1 text-sm leading-6 text-[#52647b]">Luồng dạy học là chức năng riêng; các con số ở workbench này vẫn chỉ là mô phỏng.</p></div>
            <Link href="/dashboard-new/teaching-review" className="vt-button vt-button-primary min-h-12 shrink-0 gap-2">Mở lượt ôn dạy học <ArrowRight aria-hidden="true" size={18} /></Link>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
