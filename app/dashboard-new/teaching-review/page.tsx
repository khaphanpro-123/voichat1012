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
type TeachingProgress = {
  progress: { vocabularyCount: number; reviewCounterTotal: number; dueCount: number };
  recentWords: { id: string; word: string; algorithm: string; timesReviewed: number;
    lastReviewedAt: string; nextReviewDate: string | null }[];
  receipts: { id: string; answeredAt: string; algorithm: string; senseText: string; quality: number }[];
};
const displayTime = (value: string | null) => value ? new Date(value).toLocaleString("vi-VN") : "Chưa có lịch";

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
  const [sessionSavedCount, setSessionSavedCount] = useState(0);
  const [progress, setProgress] = useState<TeachingProgress | null>(null);
  const [progressError, setProgressError] = useState("");
  const loadProgress = useCallback(async () => {
    try {
      const response = await fetch("/api/teaching-review?view=progress", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error("Không tải được tiến độ đã lưu. Hãy thử tải lại.");
      setProgress(data);
      setProgressError("");
    } catch {
      setProgressError("Không tải được tiến độ đã lưu. Hãy thử tải lại; chưa thể xác nhận danh sách đang trống.");
    }
  }, []);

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
  useEffect(() => { void loadProgress(); }, [loadProgress]);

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
      if (!response.ok || data.success !== true) throw new Error(response.status === 409 ? `${data.message || "Bài ôn đã thay đổi."} Hãy tải lại.` : data.message || "Không lưu được bài ôn.");
      // Preview issues one receipt for the card being displayed. Fetch the next
      // card only after this response commits; never consume prefetched receipts.
      setWords((previous) => current.receiptId ? [] : previous.slice(1));
      setReveal(false);
      setWritten("");
      setAudioPlayedReceiptId(null);
      setMessage(`Đã lưu với ${data.algorithm.toUpperCase()}; dự kiến ôn lại sau ${data.intervalDays} ngày.${data.receiptId ? ` Mã biên nhận: ${data.receiptId}.` : ""}`);
      setSessionSavedCount(count => count + 1);
      await loadProgress();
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
  const ratingLabels = ["Không nhớ", "Rất khó", "Cần gợi ý", "Nhớ một phần", "Nhớ khá rõ", "Nhớ rõ"];
  return <DashboardLayout>
    <div className="vt-shell min-h-full px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/dashboard-new/vocabulary" className="inline-flex min-h-11 items-center gap-2 rounded-lg font-semibold text-[#304a84] hover:underline"><ArrowLeft size={18} aria-hidden="true" /> Kho từ vựng</Link>
      <header className="rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-blue-700 p-6 sm:p-8 text-white">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-blue-200">VietTalk · Luyện tập cá nhân</p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight">Một từ. Một lần nhớ lại.</h1>
        <p className="mt-3 text-blue-100">Thử nhớ trước khi xem gợi ý. Tự đánh giá để đặt lịch cho lần ôn tiếp theo.</p>
        <p role="status" className="mt-5 inline-flex rounded-full border border-blue-300/40 px-3 py-1 text-sm text-blue-50">Đã xác nhận lưu {sessionSavedCount} lượt trong phiên mở trang này</p>
      </header>
      <ol aria-label="Các bước ôn từ" className="grid grid-cols-3 gap-2 text-center text-sm">
        {["Thử nhớ", "Đối chiếu gợi ý", "Tự đánh giá & lưu"].map((label, index) => <li key={label}
          className={`rounded-xl border p-3 ${current && (reveal ? index === 2 : index === 0) ? "border-blue-300 bg-blue-50 text-blue-900" : "border-slate-200 bg-white text-slate-600"}`}>
          <span className="mb-1 block text-xs font-bold">0{index + 1}</span>{label}
        </li>)}
      </ol>
      <aside className="vt-status vt-status-info border-l-4">
        <strong>Chế độ dạy học · bản thử nghiệm kỹ thuật.</strong> HLR và DART dùng hệ số mẫu cố định; chưa có bằng chứng hiệu quả học tập. Dạng bài theo quy tắc thử nghiệm, không chấm tự động, không dùng AI trả phí và không tạo dữ liệu nghiên cứu.
      </aside>
      <details className="vt-card p-5 sm:p-6">
      <summary className="cursor-pointer font-semibold text-[#14243f]">Tùy chọn lịch ôn · {activeAlgorithm.toUpperCase()}</summary>
      <div className="mt-4 space-y-2">
      <label className="block font-semibold text-[#14243f]" htmlFor="teaching-algorithm">Cách lên lịch</label>
      <select id="teaching-algorithm" value={activeAlgorithm} disabled={busy || Boolean(current?.teachingAlgorithm)} onChange={(event) => setAlgorithm(event.target.value as Algorithm)}
        className="vt-field w-full disabled:bg-[#edf2f7]">
        <option value="sm2">SM-2 — ôn tập thông thường</option>
        <option value="hlr">HLR — mô hình mẫu, alpha = 0</option>
        <option value="dart">DART — mô hình mẫu, hệ số cố định</option>
      </select>
      {current?.teachingAlgorithm && <p className="vt-muted text-sm">Từ này đã gắn với {current.teachingAlgorithm.toUpperCase()}; không thể đổi thuật toán sau lần ôn đầu.</p>}
      </div></details>
      {loading ? <div role="status" className="vt-card p-8 text-center text-[#52647b]">Đang tải từ cần ôn…</div> : error && !current ? <div className="vt-card space-y-4 p-8 text-center"><p className="text-[#52647b]">Không tải được danh sách. Vui lòng thử lại.</p><button type="button" onClick={() => void load()} className="vt-button vt-button-primary">Thử tải lại</button></div> : !current ? <div className="vt-card space-y-4 p-8 text-center"><BookOpen aria-hidden="true" className="mx-auto text-[#0e7490]" size={36} /><h2 className="text-xl font-bold text-[#14243f]">Bạn đã xong phần ôn hiện tại</h2><p className="vt-muted">Chưa có từ đến hạn. Bạn có thể thêm từ trong kho từ vựng.</p><Link href="/dashboard-new/vocabulary" className="vt-button vt-button-secondary">Mở kho từ vựng</Link></div> : <section className="vt-card space-y-5 p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#52647b]"><span>Còn {words.length} từ</span><span>Đã ôn từ này {current.timesReviewed} lần</span></div>
        <h2 className="text-3xl font-bold text-[#14243f] sm:text-4xl">{current.word}</h2>
        <p className="inline-flex rounded-full bg-[#e7effb] px-3 py-1 text-sm font-semibold text-[#304a84]">{typeLabels[current.task.type]}</p>
        <p className="text-lg leading-relaxed text-[#14243f]">{current.task.prompt}</p>
        {current.receiptId && <details className="vt-muted text-xs"><summary className="min-h-11 cursor-pointer py-3">Thông tin quy tắc của bài này</summary><p>Quy tắc thời điểm: {current.ruleVersions?.timing}; quy tắc chọn: {current.ruleVersions?.selection}; ngữ cảnh: {current.selectedContent?.contextId}; nghĩa: {current.selectedContent?.senseId}; prompt: {current.selectedContent?.promptVersion}; cách trình bày: {current.ruleVersions?.presentation}.</p></details>}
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{ratingLabels.map((label, quality) => <button key={quality} type="button" disabled={busy} onClick={() => void rate(quality)}
            aria-label={`Mức nhớ ${quality}: ${label}`} className="vt-button vt-button-secondary min-w-11 flex-col py-3 disabled:opacity-50"><span className="text-lg">{quality}</span><span className="text-xs">{label}</span></button>)}</div>
          {busy && <p role="status" className="text-sm text-blue-800">Đang xác nhận lưu lượt ôn…</p>}
        </>}
      </section>}
      {error && <p role="alert" className="vt-status vt-status-danger">{error}</p>}
      {message && <p role="status" className="vt-status vt-status-success">{message}</p>}
      <section className="vt-card space-y-4 p-5 sm:p-6" aria-labelledby="teaching-progress-title">
        <h2 id="teaching-progress-title" className="text-xl font-bold text-[#14243f]">Tiến độ dạy học đã lưu</h2>
        <p className="vt-muted text-sm">Mức nhớ là tự đánh giá, không phải điểm kiểm tra hay kết quả nghiên cứu. Không lưu nội dung câu trả lời bạn gõ.</p>
        {progressError ? <p role="alert" className="vt-status vt-status-danger">{progressError}</p> : !progress ? <p role="status">Đang tải tiến độ…</p> : <>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div><dt className="vt-muted text-sm">Từ trong kho</dt><dd className="text-xl font-bold">{progress.progress.vocabularyCount}</dd></div>
            <div><dt className="vt-muted text-sm">Tổng bộ đếm lượt ôn</dt><dd className="text-xl font-bold">{progress.progress.reviewCounterTotal}</dd></div>
            <div><dt className="vt-muted text-sm">Từ đến hạn</dt><dd className="text-xl font-bold">{progress.progress.dueCount}</dd></div>
          </dl>
          <p className="vt-muted text-sm">Bộ đếm của các từ đang dùng lịch SM-2/HLR/DART có thể bao gồm hoạt động trước khi gắn lịch dạy học; không phải số biên nhận hoàn tất.</p>
          <h3 className="font-semibold">Trạng thái gần nhất của từng từ</h3>
          <p className="vt-muted text-sm">Tối đa 20 từ mới ôn gần đây; đây không phải nhật ký đầy đủ từng lượt ôn.</p>
          {!progress.recentWords.length ? <p className="vt-muted">Chưa có từ được ôn và lưu bằng lịch dạy học.</p> : <ul className="space-y-3">
            {progress.recentWords.map(word => <li key={word.id} className="rounded-xl border border-[#dbe3ef] p-3">
              <strong>{word.word}</strong> · {word.algorithm.toUpperCase()} · {word.timesReviewed} lượt
              <p className="vt-muted text-sm">Đã ôn: {displayTime(word.lastReviewedAt)} · Ôn tiếp: {displayTime(word.nextReviewDate)}</p>
            </li>)}
          </ul>}
          <h3 className="font-semibold">Biên nhận hoàn tất ba quyết định</h3>
          <p className="vt-muted text-sm">Chỉ chế độ thử ba quyết định phát hành biên nhận; chế độ ôn thông thường lưu tiến độ từng từ ở trên.</p>
          {!progress.receipts.length ? <p className="vt-muted">Chưa có biên nhận hoàn tất.</p> : <ul className="space-y-3">
            {progress.receipts.map(receipt => <li key={receipt.id} className="rounded-xl border border-[#dbe3ef] p-3 text-sm">
              <p>{receipt.senseText} · {receipt.algorithm.toUpperCase()} · Tự đánh giá: {receipt.quality}/5</p>
              <p className="vt-muted">{displayTime(receipt.answeredAt)} · Mã: <span className="break-all">{receipt.id}</span></p>
            </li>)}
          </ul>}
        </>}
        <button type="button" onClick={() => void loadProgress()} className="vt-button vt-button-secondary">Tải lại tiến độ</button>
      </section>
      <button type="button" onClick={() => void load()} disabled={loading || busy} className="vt-button vt-button-secondary gap-2"><RotateCcw size={16} aria-hidden="true" /> Tải lại danh sách</button>
      </div>
    </div>
  </DashboardLayout>;
}
