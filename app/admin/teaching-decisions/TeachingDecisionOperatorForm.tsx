"use client";

import { useState } from "react";

type Algorithm = "sm2" | "hlr" | "dart";
type Medium = "text" | "text_audio";
type Item = { wordId: string; senseId: string; senseText: string; contextId: string;
  contextText: string; promptVersion: string; taskFormat: 0 | 1 | 2 | 3; medium: Medium };

const emptyItem = (suffix: "a" | "b"): Item => ({
  wordId: suffix === "a" ? "111111111111111111111111" : "222222222222222222222222",
  senseId: `synthetic-qa-${suffix}`, senseText: "synthetic test only",
  contextId: `synthetic-qa-context-${suffix}`, contextText: "Synthetic example.",
  promptVersion: `synthetic-qa-prompt-${suffix}`, taskFormat: suffix === "a" ? 0 : 1,
  medium: suffix === "a" ? "text" : "text_audio",
});

export default function TeachingDecisionOperatorPage() {
  const [algorithm, setAlgorithm] = useState<Algorithm>("dart");
  const [timingVersion, setTimingVersion] = useState("synthetic-qa-timing-1");
  const [selectionVersion, setSelectionVersion] = useState("synthetic-qa-selection-1");
  const [presentationVersion, setPresentationVersion] = useState("synthetic-qa-presentation-1");
  const [items, setItems] = useState<Item[]>([emptyItem("a"), emptyItem("b")]);
  const [generated, setGenerated] = useState("");
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const updateItem = <K extends keyof Item>(index: number, key: K, value: Item[K]) => {
    setGenerated("");
    setItems((current) => current.map((item, at) => at === index ? { ...item, [key]: value } : item));
  };

  async function validate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setStatus(""); setStatusIsError(false); setGenerated("");
    try {
      const response = await fetch("/api/admin/teaching-decisions/config", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { timingRuleVersion: timingVersion, algorithm,
          selectionRuleVersion: selectionVersion, presentationRuleVersion: presentationVersion, items } }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Không thể xác thực cấu hình.");
      setGenerated(data.json);
      setStatus("Cấu hình hợp lệ. JSON chỉ được trả về trình duyệt; hệ thống chưa lưu hoặc áp dụng cấu hình.");
    } catch (error) {
      setStatusIsError(true);
      setStatus(error instanceof Error ? error.message : "Không thể xác thực cấu hình.");
    } finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-8 sm:py-10">
    <header className="space-y-2">
      <p className="text-sm font-semibold uppercase tracking-wide text-cyan-800">Preview · synthetic QA only</p>
      <h1 className="text-3xl font-bold text-slate-900">Cấu hình WHEN–WHAT–HOW</h1>
      <p className="max-w-3xl text-slate-600">Tạo JSON đã kiểm tra cho Vercel Preview. Trang này không đọc biến môi trường, không lưu cấu hình và không dùng dữ liệu học sinh hoặc dữ liệu nghiên cứu.</p>
    </header>
    <aside className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      Chỉ dùng ID và nội dung mô phỏng. Sau khi sao chép, operator tự đặt JSON vào biến <code>TEACHING_DECISION_RULES_JSON</code> của Preview; thao tác này không được thực hiện từ trang.
    </aside>
    <form onSubmit={validate} className="space-y-6" aria-describedby="operator-status">
      <fieldset className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
        <legend className="px-2 font-semibold text-slate-900">WHEN · thời điểm</legend>
        <label className="space-y-1 text-sm font-medium">Thuật toán
          <select value={algorithm} onChange={(e) => { setAlgorithm(e.target.value as Algorithm); setGenerated(""); }} className="block min-h-11 w-full rounded-lg border px-3">
            <option value="sm2">SM-2</option><option value="hlr">HLR prototype</option><option value="dart">DART prototype</option>
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Phiên bản quy tắc thời điểm
          <input required value={timingVersion} onChange={(e) => { setTimingVersion(e.target.value); setGenerated(""); }} className="block min-h-11 w-full rounded-lg border px-3" />
        </label>
      </fieldset>
      <fieldset className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
        <legend className="px-2 font-semibold text-slate-900">Phiên bản WHAT và HOW</legend>
        <label className="space-y-1 text-sm font-medium">Quy tắc chọn nội dung
          <input required value={selectionVersion} onChange={(e) => { setSelectionVersion(e.target.value); setGenerated(""); }} className="block min-h-11 w-full rounded-lg border px-3" />
        </label>
        <label className="space-y-1 text-sm font-medium">Quy tắc trình bày
          <input required value={presentationVersion} onChange={(e) => { setPresentationVersion(e.target.value); setGenerated(""); }} className="block min-h-11 w-full rounded-lg border px-3" />
        </label>
      </fieldset>
      {items.map((item, index) => <fieldset key={index} className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
        <legend className="px-2 font-semibold text-slate-900">Synthetic item {index + 1}</legend>
        {(["wordId", "senseId", "senseText", "contextId", "contextText", "promptVersion"] as const).map((key) => <label key={key} className={`space-y-1 text-sm font-medium ${key === "contextText" ? "sm:col-span-2" : ""}`}>{key}
          <input required value={item[key]} onChange={(e) => updateItem(index, key, e.target.value)} className="block min-h-11 w-full rounded-lg border px-3" />
        </label>)}
        <label className="space-y-1 text-sm font-medium">Task format
          <select value={item.taskFormat} onChange={(e) => updateItem(index, "taskFormat", Number(e.target.value) as Item["taskFormat"])} className="block min-h-11 w-full rounded-lg border px-3">
            <option value={0}>0 · nhận biết</option><option value={1}>1 · cloze</option><option value={2}>2 · viết câu</option><option value={3}>3 · diễn đạt lại</option>
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Medium
          <select value={item.medium} onChange={(e) => updateItem(index, "medium", e.target.value as Medium)} className="block min-h-11 w-full rounded-lg border px-3">
            <option value="text">Text</option><option value="text_audio">Text + browser audio</option>
          </select>
        </label>
      </fieldset>)}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} type="submit" className="min-h-11 rounded-lg bg-cyan-800 px-5 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Đang kiểm tra…" : "Kiểm tra và tạo JSON"}</button>
        <button type="button" disabled={items.length >= 2} onClick={() => setItems((current) => [...current, emptyItem("b")])} className="min-h-11 rounded-lg border px-5 py-2 font-semibold disabled:opacity-50">Thêm item (tối đa 2)</button>
        <button type="button" disabled={items.length <= 1} onClick={() => { setItems((current) => current.slice(0, -1)); setGenerated(""); }} className="min-h-11 rounded-lg border px-5 py-2 font-semibold disabled:opacity-50">Bỏ item cuối</button>
      </div>
    </form>
    <p id="operator-status" role={statusIsError ? "alert" : "status"} aria-live={statusIsError ? "assertive" : "polite"}
      className="min-h-6 text-sm font-medium text-slate-700">{status}</p>
    {generated && <section className="space-y-2" aria-labelledby="generated-heading">
      <h2 id="generated-heading" className="text-xl font-bold">JSON đã xác thực · chưa lưu</h2>
      <textarea readOnly value={generated} rows={8} aria-label="JSON cấu hình đã xác thực" className="w-full rounded-xl border bg-slate-950 p-4 font-mono text-sm text-slate-50" />
      <button type="button" onClick={async () => {
        try {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await navigator.clipboard.writeText(generated);
          setStatusIsError(false); setStatus("Đã sao chép JSON.");
        } catch {
          setStatusIsError(true); setStatus("Không thể sao chép tự động. Hãy chọn và sao chép JSON thủ công.");
        }
      }} className="min-h-11 rounded-lg border px-5 py-2 font-semibold">Sao chép JSON</button>
    </section>}
  </main>;
}
