"use client";
import { useState } from "react";
import type { PublicAssessmentForm, AssessmentStage } from "@/lib/ageAssessments";
const labels = { A: "A · Pretest", B: "B · Posttest ngay", C: "C · Kiểm tra trì hoãn" };
export default function Demo({ forms }: { forms: PublicAssessmentForm[] }) {
  const [age, setAge] = useState("g7_9"), [stage, setStage] = useState<AssessmentStage>("A");
  const [approved, setApproved] = useState<string[]>([]), [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string,string>>({}), [completed, setCompleted] = useState<string[]>([]);
  const [practiceEnded, setPracticeEnded] = useState(false), [elapsed, setElapsed] = useState(0), [delay, setDelay] = useState(7);
  const form = forms.find(f => f.ageGroup === age && f.stage === stage)!;
  const done = completed.includes(form.formId), baseline = completed.includes(`${age}-A`);
  const eligible = approved.includes(form.formHash) && !done && (stage === "A" || (baseline && practiceEnded && (stage === "B" ? elapsed === 0 : elapsed >= delay)));
  function resetView() { setStarted(false); setAnswers({}); }
  return <main style={{ minHeight: "100vh", background: "#eef3f9", color: "#18334b", padding: "36px 5%", fontSize: 18 }}><div style={{ maxWidth: 1050, margin: "auto" }}>
    <p>VIETTALK · BỘ ĐO BẢN NHÁP · MÔ PHỎNG TRONG TRÌNH DUYỆT</p><h1 style={{ fontSize: 40 }}>Pretest → luyện tập → posttest → trì hoãn</h1>
    <p>4 nhóm tuổi · 3 dạng đề · 6 mục từ mỗi đề. Đây là số lượng nguyên mẫu để bạn duyệt, chưa phải công cụ đo đã xác thực. Mọi thao tác và câu trả lời chỉ ở bộ nhớ trang; không gửi lên máy chủ.</p>
    <p><a href="/demo/research-framework">← Demo khung DART</a> · <a href="/demo/admissions">Duyệt ngân hàng theo tuổi và cấp mã trước pretest</a> · <a href="/teaching/assessment-review">Trang giáo viên duyệt thật (cần quyền riêng)</a></p>
    <section style={{ background: "white", padding: 24, borderRadius: 16 }}><label>Nhóm tuổi <select value={age} onChange={e => { setAge(e.target.value); resetView(); setPracticeEnded(false); setElapsed(0); }}>
      {[['g7_9','7–9'],['g11_12','11–12'],['g15_16','15–16'],['g18_19','18–19']].map(([id,text]) => <option key={id} value={id}>{text}</option>)}</select></label>{" "}
      <label>Dạng đề <select value={stage} onChange={e => { setStage(e.target.value as AssessmentStage); resetView(); }}>{(["A","B","C"] as const).map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></label>
      <p><strong>{labels[stage]}</strong> · {form.version} · {done ? "Đã nộp trong mô phỏng" : "Chưa nộp"}</p>
      <p>{form.support.delivery} {form.support.responseAccommodation}</p>
      <button onClick={() => setApproved(old => [...old, form.formHash])}>Mô phỏng giáo viên duyệt nguyên đề</button>{" "}
      <button onClick={() => { setApproved(old => old.filter(h => h !== form.formHash)); setStarted(false); }}>Mô phỏng thu hồi đề</button>
      <details style={{ marginTop: 20 }}><summary>Lịch giả để kiểm tra chức năng</summary>
        <p>Lịch thật phải được chốt trong đề cương và cấu hình phía máy chủ. Giá trị dưới đây chỉ là ví dụ mô phỏng, không phải lịch Word đã chốt.</p>
        <label>Khoảng trì hoãn minh họa (ngày) <input type="number" min="1" max="60" value={delay} onChange={e => setDelay(Math.max(1,Number(e.target.value)))} /></label>
        <p><button disabled={!baseline} onClick={() => { setPracticeEnded(true); setElapsed(0); resetView(); }}>Mô phỏng hoàn tất luyện tập</button>{" "}<button disabled={!practiceEnded} onClick={() => { setElapsed(delay); resetView(); }}>Chuyển đồng hồ giả đến ngày {delay}</button></p>
        <p>Trạng thái luyện tập: {practiceEnded ? `đã kết thúc ${elapsed} ngày giả trước` : "chưa kết thúc"}. Ngày giả không thay đổi đồng hồ máy chủ.</p>
      </details>
    </section>
    <section style={{ background: "white", marginTop: 22, padding: 24, borderRadius: 16 }}>
      <h2>Nội dung đề {stage}</h2><p>{form.instructions}</p><p>{form.support.assistanceRule}</p>
      <button disabled={!eligible} onClick={() => setStarted(true)}>Bắt đầu bài mô phỏng</button>
      {!eligible && <p>Chưa thể bắt đầu: cần duyệt nguyên đề, đúng thứ tự/mốc thời gian, và chưa nộp dạng đề này.</p>}
      {form.items.map((item,i) => <article key={item.itemId} style={{ borderTop: "1px solid #d6e1ec", padding: "20px 0" }}>
        <p><strong>Câu {i+1}</strong> · {item.construct === 'recognition' ? 'Nhận diện' : item.construct === 'cued_recall' ? 'Nhớ lại có gợi ý' : 'Dùng từ trong câu'}</p><p>{item.prompt}</p>
        {item.options ? item.options.map(option => <label key={option.id} style={{ display: "block", padding: 7 }}><input type="radio" name={item.itemId} disabled={!started || !eligible} checked={answers[item.itemId] === option.id} onChange={() => setAnswers(old => ({ ...old, [item.itemId]: option.id }))} /> {option.text}</label>) :
          <textarea disabled={!started || !eligible} value={answers[item.itemId] ?? ""} placeholder="Có thể để trống" onChange={e => setAnswers(old => ({ ...old, [item.itemId]: e.target.value }))} style={{ width: "100%", minHeight: 75, fontSize: 18 }} />}
        <small>Mã mục: {item.targetId} · ngữ cảnh {item.contextId} · rubric {item.rubric.version}</small>
      </article>)}
      <button disabled={!started || !eligible} onClick={() => { setCompleted(old => [...old,form.formId]); setStarted(false); setAnswers({}); }}>Nộp mô phỏng (câu trống ghi là chưa trả lời)</button>
      {done && <p role="status">Đã ghi trạng thái nộp giả. Không hiển thị đáp án giữa các lần đo. Câu sản sinh cần người chấm độc lập; không có điểm tổng hoặc mức CEFR được suy ra.</p>}
    </section><p>A/B/C giữ cùng mục từ và loại năng lực nhưng đổi câu dẫn/ngữ cảnh. Chưa có bằng chứng ba đề tương đương về đo lường hoặc điểm số có thể so trực tiếp giữa các nhóm tuổi.</p>
  </div></main>;
}
