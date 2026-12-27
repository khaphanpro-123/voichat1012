"use client";
import { useState } from "react";
export default function Demo() {
  const [status, setStatus] = useState("pending");
  const [age, setAge] = useState("15–16");
  const [approvedAge, setApprovedAge] = useState("");
  const [version, setVersion] = useState(1);
  const [approvedVersion, setApprovedVersion] = useState(0);
  const [served, setServed] = useState(false);
  const [history, setHistory] = useState<number[]>([0, 2]);
  const [current, setCurrent] = useState(1);
  const permitted = status === "approved" && age === approvedAge && version === approvedVersion;
  const prior = history.at(-1)!;
  const h = 2 ** 1.2 * Math.exp(0.35 * [0, .33, .66, 1][prior]);
  return <main style={{ background: "#f4f7fb", color: "#173047", minHeight: "100vh", padding: "40px 5%", fontSize: 18 }}>
    <div style={{ maxWidth: 1080, margin: "auto" }}><p>VIETTALK · DEMO DỮ LIỆU GIẢ</p><h1 style={{ fontSize: 42 }}>Duyệt học liệu → giao bài → ghi lịch sử</h1>
      <p>Mọi thao tác chỉ nằm trong bộ nhớ trình duyệt. Tải lại sẽ đặt lại demo. Không gọi AI hoặc cơ sở dữ liệu.</p>
      <p><a href="/demo/assessments">Xem bộ câu hỏi pretest, posttest và trì hoãn cho bốn nhóm tuổi →</a></p>
      <p><a href="/demo/admissions">Duyệt từ–nghĩa và cấp mã baseline trước pretest →</a></p>
      <section style={{ background: "white", padding: 28, borderRadius: 18, marginTop: 24 }}><h2>1. Giáo viên duyệt</h2>
        <p>Mục minh họa: <strong>contribute</strong> · “give something to help achieve a goal” · phiên bản {version}</p>
        <p>Đề minh họa: Complete “Each student can ____ one idea.” · đáp án: contribute.</p>
        <label>Nhóm tuổi <select value={age} onChange={e => { setAge(e.target.value); setServed(false); }}>{["7–9", "11–12", "15–16", "18–19"].map(g => <option key={g}>{g}</option>)}</select></label>
        <p>Trạng thái: <strong>{permitted ? `Đã duyệt cho ${age}` : "Chưa có phê duyệt hợp lệ"}</strong></p>
        <button onClick={() => { setStatus("approved"); setApprovedAge(age); setApprovedVersion(version); }}>Duyệt bản này</button>{" "}
        <button onClick={() => { setStatus("revoked"); setServed(false); }}>Thu hồi</button>{" "}<button onClick={() => { setVersion(v => v + 1); setServed(false); }}>Sửa nội dung (tăng phiên bản)</button>
      </section>
      <section style={{ background: "white", padding: 28, borderRadius: 18, marginTop: 24 }}><h2>2. Người học nhận bài</h2>
        <button disabled={!permitted} onClick={() => setServed(true)}>Giao nhiệm vụ đã duyệt</button><p>{served && permitted ? "Đã giao: Each student can ____ one idea." : "Chỉ giao khi đúng nhóm tuổi, đúng phiên bản và chưa bị thu hồi."}</p></section>
      <section style={{ background: "white", padding: 28, borderRadius: 18, marginTop: 24 }}><h2>3. DART dùng lượt hoàn tất trước</h2>
        <p>Lịch sử giả đã hoàn tất: {history.join(" → ")} · <strong>d_prev = {prior}</strong></p>
        <label>Dạng bài của lượt hiện tại <select value={current} onChange={e => setCurrent(Number(e.target.value))}>{[0,1,2,3].map(t => <option key={t}>{t}</option>)}</select></label>
        <p>h minh họa = {h.toFixed(3)} ngày; p sau 1 ngày = {(2 ** (-1 / h)).toFixed(3)}. Đổi dạng bài hiện tại không đổi dự báo này.</p>
        <button onClick={() => setHistory(old => [...old, current])}>Mô phỏng hoàn tất lượt hiện tại</button>
        <p>Tham số minh họa cố định, không phải mô hình được huấn luyện hay kết quả nghiên cứu. Kiểm thử backend mới là bằng chứng cho cách dựng d_prev.</p>
      </section>
    </div></main>;
}
