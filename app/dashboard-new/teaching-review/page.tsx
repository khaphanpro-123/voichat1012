"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";

type Algorithm = "sm2" | "hlr" | "dart";
type Word = { id: string; word: string; meaning: string; example: string; level: string; timesReviewed: number;
  teachingAlgorithm: Algorithm | null; task: { type: 0 | 1 | 2 | 3; prompt: string; answerHint: string } };

export default function TeachingReviewPage() {
  const [algorithm, setAlgorithm] = useState<Algorithm>("sm2");
  const [words, setWords] = useState<Word[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [written, setWritten] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/teaching-review?limit=20", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Vui lòng đăng nhập lại." : "Không tải được từ cần ôn.");
      const data = await response.json();
      setWords(data.words ?? []);
      setReveal(false);
      setWritten("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được từ cần ôn.");
    } finally {
      setLoading(false);
    }
  }, []);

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
        body: JSON.stringify({ vocabularyId: current.id, quality, algorithm: current.teachingAlgorithm ?? algorithm }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 409 ? `${data.message || "Bài ôn đã thay đổi."} Hãy tải lại.` : data.message || "Không lưu được bài ôn.");
      setWords((previous) => previous.slice(1));
      setReveal(false);
      setWritten("");
      setMessage(`Đã lưu với ${data.algorithm.toUpperCase()}; dự kiến ôn lại sau ${data.intervalDays} ngày.`);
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
    <main className="mx-auto max-w-2xl space-y-5 p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">Ôn từ vựng cá nhân</h1>
      <p className="rounded-lg border border-amber-600 bg-amber-50 p-3 text-sm text-slate-900">
        Chế độ dạy học, không phải nghiên cứu DART. HLR và DART dùng hệ số mẫu cố định; chưa có bằng chứng hiệu quả từ học sinh. Dạng bài được chọn theo quy tắc thử nghiệm dựa trên số lần ôn và câu ví dụ, không chấm tự động hoặc dùng AI trả phí. Hãy tự đánh giá câu trả lời của mình.
      </p>
      <label className="block font-medium text-slate-900" htmlFor="teaching-algorithm">Cách lên lịch</label>
      <select id="teaching-algorithm" value={activeAlgorithm} disabled={busy || Boolean(current?.teachingAlgorithm)} onChange={(event) => setAlgorithm(event.target.value as Algorithm)}
        className="min-h-11 w-full rounded-lg border border-slate-500 bg-white px-3 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
        <option value="sm2">SM-2 — ôn tập thông thường</option>
        <option value="hlr">HLR — mô hình mẫu, alpha = 0</option>
        <option value="dart">DART — mô hình mẫu, hệ số cố định</option>
      </select>
      {current?.teachingAlgorithm && <p className="text-sm text-slate-700">Từ này đã gắn với {current.teachingAlgorithm.toUpperCase()}; không thể đổi thuật toán sau lần ôn đầu.</p>}
      {loading ? <p role="status">Đang tải từ cần ôn…</p> : error && !current ? <button type="button" onClick={() => void load()} className="min-h-11 rounded-lg bg-blue-700 px-4 text-white">Thử tải lại</button> : !current ? <p>Hiện không có từ đến hạn. Bạn có thể thêm từ trong kho từ vựng.</p> : <section className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
        <p className="text-sm text-slate-700">Còn {words.length} từ · Đã ôn từ này {current.timesReviewed} lần</p>
        <h2 className="text-3xl font-bold text-slate-900">{current.word}</h2>
        <p className="text-sm font-semibold text-blue-900">Dạng bài: {typeLabels[current.task.type]}</p>
        <p className="text-lg text-slate-900">{current.task.prompt}</p>
        {!reveal ? <>
          {current.task.type !== 0 && <label className="block text-slate-900" htmlFor="teaching-answer">Câu trả lời của bạn
            <textarea id="teaching-answer" value={written} onChange={(event) => setWritten(event.target.value)} rows={3}
              className="mt-2 w-full rounded-lg border border-slate-500 p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" />
          </label>}
          <button type="button" disabled={current.task.type !== 0 && !written.trim()} onClick={() => setReveal(true)} className="min-h-11 rounded-lg bg-blue-700 px-4 font-medium text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">Hiện gợi ý và tự đánh giá</button>
        </> : <>
          <p className="text-lg text-slate-900">{current.task.answerHint}</p>
          <p className="text-sm text-slate-700">Tự đánh giá mức nhớ từ 0 (không nhớ) đến 5 (nhớ rõ):</p>
          <div className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4, 5].map((quality) => <button key={quality} type="button" disabled={busy} onClick={() => void rate(quality)}
            aria-label={`Mức nhớ ${quality}`} className="min-h-11 min-w-11 rounded-lg border border-blue-800 bg-blue-50 font-semibold text-blue-900 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">{quality}</button>)}</div>
        </>}
      </section>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {message && <p role="status" className="text-green-800">{message}</p>}
      <button type="button" onClick={() => void load()} disabled={loading || busy} className="min-h-11 rounded-lg border border-slate-500 px-4 text-slate-900 disabled:opacity-50">Tải lại danh sách</button>
    </main>
  </DashboardLayout>;
}
