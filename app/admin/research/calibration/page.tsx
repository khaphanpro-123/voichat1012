"use client";

import { useState } from "react";
import { analyseCalibration, DIMENSIONS, type Manifest, type Rating, type TeacherFile, type LlmRow, type Scores } from "@/lib/judgeCalibration";

const labels: Record<keyof Scores, string> = {
  form: "Hình thức", meaning: "Nghĩa", use: "Cách dùng", contextFit: "Phù hợp ngữ cảnh",
};

function saveJson(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  URL.revokeObjectURL(url);
}

async function readJson(file: File | undefined) {
  if (!file) throw new Error("Chưa chọn tệp.");
  return JSON.parse(await file.text());
}

export default function JudgeCalibrationPage() {
  const [mode, setMode] = useState<"teacher" | "coordinator">("teacher");
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [raterId, setRaterId] = useState("");
  const [ratings, setRatings] = useState<Record<string, Partial<Scores>>>({});
  const [teacherA, setTeacherA] = useState<TeacherFile | null>(null);
  const [teacherB, setTeacherB] = useState<TeacherFile | null>(null);
  const [llm, setLlm] = useState<LlmRow[] | null>(null);
  const [report, setReport] = useState<ReturnType<typeof analyseCalibration> | null>(null);
  const [error, setError] = useState("");

  const itemKey = (a: string, b: string) => `${a}\u0000${b}`;
  const loadManifest = async (file?: File) => {
    try {
      const parsed = await readJson(file) as Manifest;
      if (!parsed.rubricVersion || !parsed.frozenAt || !Array.isArray(parsed.items) || !parsed.items.length ||
          parsed.items.some((i) => !i.testResultId || !i.itemId || !i.prompt || !i.response)) {
        throw new Error("Manifest cần rubricVersion, frozenAt và các mục có ID, đề bài, câu trả lời.");
      }
      setManifest(parsed); setRatings({}); setReport(null); setError("");
    } catch (e) { setError((e as Error).message); }
  };
  const exportTeacher = () => {
    try {
      if (!manifest || !raterId.trim() || raterId.trim().startsWith("llm:")) throw new Error("Cần mã người chấm và manifest.");
      const all: Rating[] = manifest.items.map((i) => {
        const rubric = ratings[itemKey(i.testResultId, i.itemId)] as Scores;
        if (!rubric || DIMENSIONS.some((d) => !Number.isInteger(rubric[d]) || rubric[d] < 0 || rubric[d] > 2)) {
          throw new Error(`Chưa chấm đủ bốn chiều cho ${i.itemId}.`);
        }
        return { testResultId: i.testResultId, itemId: i.itemId, rubric,
          totalScore: DIMENSIONS.reduce((sum, d) => sum + rubric[d], 0) };
      });
      saveJson(`teacher-calibration-${raterId.trim()}.json`, { judgeId: raterId.trim(), rubricVersion: manifest.rubricVersion, ratings: all });
      setError("");
    } catch (e) { setError((e as Error).message); }
  };
  const loadTeacher = async (file: File | undefined, which: "a" | "b") => {
    try { const data = await readJson(file) as TeacherFile; which === "a" ? setTeacherA(data) : setTeacherB(data); setReport(null); setError(""); }
    catch (e) { setError((e as Error).message); }
  };
  const loadLlm = async (file?: File) => {
    try {
      const data = await readJson(file);
      if (!Array.isArray(data)) throw new Error("judgescores.json phải là mảng.");
      // export_logs.py writes the four rubric dimensions as flat columns.
      setLlm(data.filter((r) => r?.judgeType === "llm").map((r) => ({ ...r, rubric: r.rubric ?? {
        form: r.form, meaning: r.meaning, use: r.use, contextFit: r.contextFit,
      } })));
      setReport(null); setError("");
    } catch (e) { setError((e as Error).message); }
  };
  const calculate = () => {
    try {
      if (!manifest || !teacherA || !teacherB || !llm) throw new Error("Cần manifest, hai bộ điểm giáo viên và judgescores.json.");
      setReport(analyseCalibration(manifest, teacherA, teacherB, llm)); setError("");
    } catch (e) { setReport(null); setError((e as Error).message); }
  };

  return <main style={{ maxWidth: 1100, margin: "0 auto", padding: 24, color: "#173047" }}>
    <h1>Hiệu chuẩn chấm bài chuyển giao</h1>
    <p>Tệp được đọc trong trình duyệt này. Trang không tải tệp lên máy chủ và không gọi AI. Chỉ sử dụng với dữ liệu được phép nghiên cứu trên máy được quản lý.</p>
    <p role="note">Bản kỹ thuật hiện chỉ dành cho quản trị viên. Không chia sẻ tài khoản admin cho giáo viên hoặc nhập câu trả lời thật vào Preview. Cần quyền người chấm riêng và dấu vết manifest trước khi chấm thật.</p>
    <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
      <button onClick={() => setMode("teacher")} aria-pressed={mode === "teacher"}>Giáo viên chấm độc lập</button>
      <button onClick={() => setMode("coordinator")} aria-pressed={mode === "coordinator"}>Đối chiếu hai giáo viên và LLM</button>
    </div>
    <label>Manifest mục hiệu chuẩn đã khóa <input type="file" accept="application/json,.json" onChange={(e) => loadManifest(e.target.files?.[0])} /></label>
    {manifest && <p>{manifest.items.length} mục · rubric {manifest.rubricVersion} · thời điểm khóa do người điều phối khai: {manifest.frozenAt}</p>}
    {error && <p role="alert" style={{ color: "#9b2335" }}>{error}</p>}
    {mode === "teacher" && manifest && <section>
      <p>Không nhập điểm LLM khi chấm. Mỗi giáo viên mở manifest riêng, tự chấm và xuất tệp điểm riêng.</p>
      <label>Mã người chấm <input value={raterId} onChange={(e) => setRaterId(e.target.value)} autoComplete="off" /></label>
      {manifest.items.map((item, index) => {
        const id = itemKey(item.testResultId, item.itemId);
        return <article key={id} style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: 18, marginTop: 18 }}>
          <h2 style={{ fontSize: 18 }}>Mục {index + 1}: {item.itemId}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
            <div><strong>Đề bài</strong><p>{item.prompt}</p><strong>Từ đích</strong><p>{item.targetWord || "Theo đề bài"}</p><strong>Bài làm</strong><p style={{ whiteSpace: "pre-wrap" }}>{item.response}</p></div>
            <div><strong>Rubric 0–2 từng chiều</strong>{DIMENSIONS.map((dim) => <label key={dim} style={{ display: "block", marginTop: 10 }}>
              {labels[dim]} <select value={ratings[id]?.[dim] ?? ""} onChange={(e) => setRatings((old) => ({ ...old,
                [id]: { ...old[id], [dim]: Number(e.target.value) } }))}>
                <option value="" disabled>Chọn điểm</option><option value="0">0</option><option value="1">1</option><option value="2">2</option>
              </select>
            </label>)}</div>
          </div>
        </article>;
      })}
      <button style={{ marginTop: 20 }} onClick={exportTeacher}>Tải tệp điểm giáo viên</button>
    </section>}
    {mode === "coordinator" && <section style={{ display: "grid", gap: 12, marginTop: 20 }}>
      <label>Điểm giáo viên 1 <input type="file" accept="application/json,.json" onChange={(e) => loadTeacher(e.target.files?.[0], "a")} /></label>
      <label>Điểm giáo viên 2 <input type="file" accept="application/json,.json" onChange={(e) => loadTeacher(e.target.files?.[0], "b")} /></label>
      <label>LLM judgescores.json từ export được phép <input type="file" accept="application/json,.json" onChange={(e) => loadLlm(e.target.files?.[0])} /></label>
      <button onClick={calculate}>Tính agreement</button>
      {report && <div role="status" style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: 18 }}>
        <h2>{report.status}</h2><p>Số mục: {report.n}; tối thiểu: {report.minimum}</p>
        <p>ICC LLM so với trung bình giáo viên: {report.llmIcc.toFixed(3)}; ngưỡng: {report.threshold}</p>
        <p>ICC giữa hai giáo viên: {report.humanIcc.toFixed(3)}</p><p>{report.caveat}</p>
        <button onClick={() => saveJson("judge-calibration-report.json", report)}>Tải báo cáo JSON</button>
      </div>}
    </section>}
  </main>;
}
