"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, RotateCcw } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";

type Algorithm = "sm2" | "hlr" | "dart";
type Word = { id: string; word: string; meaning: string; example: string; level: string; timesReviewed: number;
  teachingAlgorithm: Algorithm | null; task: { type: 0 | 1 | 2 | 3; prompt: string; answerHint: string };
  receiptId?: string; medium?: "text" | "text_audio";
  selectedContent?: { wordId: string; senseId: string; contextId: string; promptVersion: string };
  ruleVersions?: { timing: string; selection: string; presentation: string } };

export default function TeachingReviewPage() {
  const [algorithm, setAlgorithm] = useState<Algorithm>("sm2");
  const [words, setWords] = useState<Word[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [written, setWritten] = useState("");
  const [audioPlayedReceiptId, setAudioPlayedReceiptId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/teaching-review?limit=20&algorithm=${algorithm}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Vui lòng đăng nhập lại."
        : data.diagnostics?.length ? "Một số từ đến hạn thiếu lịch sử bài ôn hoặc cấu hình hợp lệ; giáo viên cần kiểm tra."
        : data.message || "Không tải được từ cần ôn.");
      if (data.diagnostics?.length) setMessage("Một số từ cũ thiếu lịch sử bài ôn hoặc cấu hình phù hợp; giáo viên cần kiểm tra.");
      setWords(data.words ?? []);
      setReveal(false);
      setWritten("");
      setAudioPlayedReceiptId(null);
    } catch (cause) {
      setWords([]);
      setError(cause instanceof Error ? cause.message : "Không tải được từ cần ôn.");
    } finally {
      setLoading(false);
    }
  }, [algorithm]);

  useEffect(() => { void load(); }, [load]);

  async function rate(quality: number) {
    const current = words[0];
    if (!current || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/teaching-review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vocabularyId: current.id, quality, algorithm: current.teachingAlgorithm ?? algorithm,
          ...(current.receiptId ? { receiptId: current.receiptId,
            audioPlayed: audioPlayedReceiptId === current.receiptId } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 409 ? `${data.message || "Bài ôn đã thay đổi."} Hãy tải lại.` : data.message || "Không lưu được bài ôn.");
      // Preview issues one receipt for the card being displayed. Fetch the next
      // card only after this response commits; never consume prefetched receipts.
      setWords((previous) => current.receiptId ? [] : previous.slice(1));
      setReveal(false);
      setWritten("");
      setAudioPlayedReceiptId(null);
      setMessage(`Đã lưu với ${data.algorithm.toUpperCase()}; dự kiến ôn lại sau ${data.intervalDays} ngày.`);
      if (current.receiptId) await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được bài ôn.");
    } finally {
      setBusy(false);
    }
  }

  const current = words[0];
  const activeAlgorithm = current?.teachingAlgorithm ?? algorithm;
  const typeLabels = ["Nhận biết nghĩa", "Điền từ", "Viết câu", "Viết lại câu"];
  return <DashboardLayout>
    <div className="vt-page min-h-full px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/dashboard-new" className="inline-flex min-h-11 items-center gap-2 rounded-lg font-semibold text-[#304a84] hover:underline"><ArrowLeft size={18} aria-hidden="true" /> Tổng quan</Link>
      <header>
        <p className="vt-kicker">Luyện tập cá nhân</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#14243f] sm:text-4xl">Ôn từ vựng</h1>
        <p className="vt-muted mt-2">Một từ mỗi lượt. Xem gợi ý, tự đánh giá rồi tiếp tục.</p>
      </header>
      <aside className="rounded-xl border-l-4 border-[#0e7490] bg-[#e8f4f7] p-4 text-sm leading-relaxed text-[#14243f]">
        <strong>Chế độ dạy học · bản thử nghiệm kỹ thuật.</strong> HLR và DART dùng hệ số mẫu cố định; chưa có bằng chứng hiệu quả học tập. Dạng bài theo quy tắc thử nghiệm, không chấm tự động, không dùng AI trả phí và không tạo dữ liệu nghiên cứu.
      </aside>
      <div className="vt-card space-y-2 p-5 sm:p-6">
      <label className="block font-semibold text-[#14243f]" htmlFor="teaching-algorithm">Cách lên lịch</label>
      <select id="teaching-algorithm" value={activeAlgorithm} disabled={busy || Boolean(current?.teachingAlgorithm)} onChange={(event) => setAlgorithm(event.target.value as Algorithm)}
        className="vt-field w-full disabled:bg-[#edf2f7]">
        <option value="sm2">SM-2 — ôn tập thông thường</option>
        <option value="hlr">HLR — mô hình mẫu, alpha = 0</option>
        <option value="dart">DART — mô hình mẫu, hệ số cố định</option>
      </select>
      {current?.teachingAlgorithm && <p className="vt-muted text-sm">Từ này đã gắn với {current.teachingAlgorithm.toUpperCase()}; không thể đổi thuật toán sau lần ôn đầu.</p>}
      </div>
      {loading ? <div role="status" className="vt-card p-8 text-center text-[#52647b]">Đang tải từ cần ôn…</div> : error && !current ? <div className="vt-card space-y-4 p-8 text-center"><p className="text-[#52647b]">Không tải được danh sách. Vui lòng thử lại.</p><button type="button" onClick={() => void load()} className="vt-button vt-button-primary">Thử tải lại</button></div> : !current ? <div className="vt-card space-y-4 p-8 text-center"><BookOpen aria-hidden="true" className="mx-auto text-[#0e7490]" size={36} /><h2 className="text-xl font-bold text-[#14243f]">Bạn đã xong phần ôn hiện tại</h2><p className="vt-muted">Chưa có từ đến hạn. Bạn có thể thêm từ trong kho từ vựng.</p><Link href="/dashboard-new/vocabulary" className="vt-button vt-button-secondary">Mở kho từ vựng</Link></div> : <section className="vt-card space-y-5 p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#52647b]"><span>Còn {words.length} từ</span><span>Đã ôn từ này {current.timesReviewed} lần</span></div>
        <h2 className="text-3xl font-bold text-[#14243f] sm:text-4xl">{current.word}</h2>
        <p className="inline-flex rounded-full bg-[#e7effb] px-3 py-1 text-sm font-semibold text-[#304a84]">{typeLabels[current.task.type]}</p>
        <p className="text-lg leading-relaxed text-[#14243f]">{current.task.prompt}</p>
        {current.receiptId && <p className="vt-muted text-xs">Quy tắc thời điểm: {current.ruleVersions?.timing}; quy tắc chọn: {current.ruleVersions?.selection}; ngữ cảnh: {current.selectedContent?.contextId}; nghĩa: {current.selectedContent?.senseId}; prompt: {current.selectedContent?.promptVersion}; cách trình bày: {current.ruleVersions?.presentation}.</p>}
        {current.medium === "text_audio" && <div className="space-y-2">
          <button type="button" className="vt-button vt-button-secondary" onClick={() => {
            if (!("speechSynthesis" in window)) { setError("Trình duyệt chưa hỗ trợ đọc âm thanh; bạn vẫn có thể học bằng văn bản."); return; }
            const utterance = new SpeechSynthesisUtterance(current.task.prompt);
            utterance.lang = "vi-VN";
            const issuedReceiptId = current.receiptId;
            utterance.onstart = () => setAudioPlayedReceiptId(issuedReceiptId ?? null);
            window.speechSynthesis.speak(utterance);
          }}>Nghe câu hỏi (âm thanh bổ trợ)</button>
          <p className="vt-muted text-xs">Văn bản luôn hiển thị để bảo đảm khả năng tiếp cận. Trạng thái nghe là báo cáo từ trình duyệt, không xác minh việc nghe thật.</p>
        </div>}
        {!reveal ? <>
          {current.task.type !== 0 && <label className="block font-medium text-[#14243f]" htmlFor="teaching-answer">Câu trả lời của bạn
            <textarea id="teaching-answer" value={written} onChange={(event) => setWritten(event.target.value)} rows={3}
              className="vt-field mt-2 w-full" />
          </label>}
          <p className="vt-muted text-sm">Câu trả lời bạn gõ không được gửi hoặc lưu; hệ thống lưu mức tự đánh giá, lịch ôn và tiến độ dạy học.</p>
          <button type="button" disabled={current.task.type !== 0 && !written.trim()} onClick={() => setReveal(true)} className="vt-button vt-button-primary w-full sm:w-auto">Hiện gợi ý và tự đánh giá</button>
        </> : <>
          <div className="rounded-xl border border-[#c7dcd9] bg-[#eff9f5] p-4"><p className="vt-kicker">Gợi ý đối chiếu</p><p className="mt-2 text-lg text-[#14243f]">{current.task.answerHint}</p></div>
          <p className="text-sm font-medium text-[#14243f]">Tự đánh giá mức nhớ từ 0 (không nhớ) đến 5 (nhớ rõ):</p>
          <div className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4, 5].map((quality) => <button key={quality} type="button" disabled={busy} onClick={() => void rate(quality)}
            aria-label={`Mức nhớ ${quality}`} className="vt-button vt-button-secondary min-w-11 disabled:opacity-50">{quality}</button>)}</div>
        </>}
      </section>}
      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-900">{message}</p>}
      <button type="button" onClick={() => void load()} disabled={loading || busy} className="vt-button vt-button-secondary gap-2"><RotateCcw size={16} aria-hidden="true" /> Tải lại danh sách</button>
      </div>
    </div>
  </DashboardLayout>;
}
