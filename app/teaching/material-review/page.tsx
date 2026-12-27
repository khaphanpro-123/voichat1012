"use client";
import { useState } from "react";

export default function MaterialReviewPage() {
  const [ageGroup, setAge] = useState("g15_16");
  const [rows, setRows] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [tasks, setTasks] = useState("[]");
  const [message, setMessage] = useState("");
  const draftTasks = JSON.parse(tasks) as any[];
  function editTask(type: number, key: string, value: unknown) {
    setTasks(JSON.stringify(draftTasks.map(t => t.type === type ? { ...t, [key]: value } : t)));
  }
  async function load() {
    const response = await fetch(`/api/material-review?ageGroup=${ageGroup}`);
    const data = await response.json();
    if (!response.ok) { setRows([]); setMessage("Cần phiên đăng nhập giáo viên hoặc quản trị viên được cấp quyền và môi trường nghiên cứu riêng đã bật."); return; }
    setRows(data.words); setMessage(""); setSelected(null);
  }
  async function save(status: string) {
    try {
      const parsed = JSON.parse(tasks);
      const response = await fetch("/api/material-review", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: selected.word.id, ageGroup, contentHash: selected.contentHash,
          revision: selected.review?.revision ?? 0, tasks: parsed, allowedTypes: parsed.map((t: any) => t.type), status }) });
      if (!response.ok) throw new Error("Không lưu được. Kiểm tra nội dung hoặc tải lại bản mới.");
      await load(); setMessage("Đã lưu quyết định và lịch sử duyệt phía máy chủ.");
    } catch (e) { setMessage((e as Error).message); }
  }
  return <main style={{ maxWidth: 1000, margin: "auto", padding: 32 }}>
    <h1>Giáo viên duyệt học liệu</h1><p>Duyệt từng mục từ và toàn bộ câu hỏi–đáp án cho đúng nhóm tuổi. Thay đổi nội dung gốc làm mất hiệu lực phê duyệt cũ.</p>
    <p><a href="/teaching/assessment-review">Duyệt nguyên bộ pretest / posttest / kiểm tra trì hoãn →</a></p>
    <p><a href="/teaching/admissions">Cấp mã trước pretest và đối chiếu hồ sơ quyền tham gia →</a></p>
    <label>Nhóm tuổi <select value={ageGroup} onChange={e => { setAge(e.target.value); setRows([]); setSelected(null); }}>
      {["g7_9", "g11_12", "g15_16", "g18_19"].map(g => <option key={g}>{g}</option>)}</select></label> <button onClick={load}>Tải học liệu</button>
    <p role="status">{message}</p>
      {rows.map(row => <button key={row.word.id} style={{ margin: 6, padding: 10 }} onClick={() => { setSelected(row); setTasks(JSON.stringify(row.review?.tasks ?? row.draftTasks ?? [], null, 2)); }}>
      {row.word.word} · {row.review?.status ?? "Chưa duyệt"}</button>)}
    {selected && <section><h2>{selected.word.word}</h2><pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(selected.word, null, 2)}</pre>
      {["Nhận diện (MCQ)", "Điền khuyết", "Tạo câu có ràng buộc", "Diễn đạt lại"].map((label, type) => {
        const task = draftTasks.find(t => t.type === type);
        return <fieldset key={type} style={{ marginTop: 18, padding: 18 }}><legend><label>
          <input type="checkbox" checked={!!task} onChange={e => setTasks(JSON.stringify(e.target.checked ? [...draftTasks, { type, prompt: "", expectedAnswer: "", ...(type === 0 ? { options: ["", "", "", ""] } : {}) }] : draftTasks.filter(t => t.type !== type)))} /> {label}</label></legend>
          {task && <><label>Đề bài<textarea value={task.prompt} onChange={e => editTask(type, "prompt", e.target.value)} style={{ display: "block", width: "100%", minHeight: 90 }} /></label>
            {type === 0 && <label>Bốn lựa chọn (mỗi dòng một lựa chọn)<textarea value={(task.options ?? []).join("\n")} onChange={e => editTask(type, "options", e.target.value.split("\n"))} style={{ display: "block", width: "100%" }} /></label>}
            <label>Đáp án / câu trả lời tham chiếu<input value={task.expectedAnswer} onChange={e => editTask(type, "expectedAnswer", e.target.value)} style={{ display: "block", width: "100%", padding: 10 }} /></label></>}
        </fieldset>;
      })}
      <p>Đây là gợi ý nháp. Chỉ duyệt sau khi kiểm tra từ–nghĩa, độ phù hợp tuổi và từng nhiệm vụ; câu sản sinh có đáp án tham chiếu, cần người chấm, không phải khóa đúng/sai duy nhất. Mã người duyệt lấy từ phiên đăng nhập.</p>
      <button onClick={() => save("approved")}>Duyệt</button> <button onClick={() => save("rejected")}>Từ chối</button> <button onClick={() => save("revoked")}>Thu hồi</button>
    </section>}
  </main>;
}
