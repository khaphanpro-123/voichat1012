"use client";

import { useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import ClassroomLessonLibrary from "@/components/ClassroomLessonLibrary";

type Question = { prompt: string; options: string[]; correctIndex?: number; targetWord?: string;
  instructionVi?: string; instructionEn?: string; feedbackVi?: string; feedbackEn?: string };
type Lesson = { id: string; title: string; questions: Question[] };
type Dashboard = { lessons: { id: string; title: string }[]; students?: { id: string; code: string }[]; attempts: { studentId?: string; lessonId: string; score: number; total: number }[] };

export default function ClassroomPage() {
  const { data: session, status } = useSession();
  // A pupil switch on a shared device must replace the whole local workspace,
  // including draft answers and any in-flight request's state setters.
  const identity = session?.user as any;
  const scope = `${identity?.classId ?? "guest"}:${identity?.teachingAccountId ?? "guest"}`;
  return <ClassroomWorkspace key={scope} session={session} status={status} />;
}

function ClassroomWorkspace({ session, status }: { session: any; status: string }) {
  const user = session?.user as any;
  const role = user?.teachingRole as "student" | "teacher" | undefined;
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([{ prompt: "", options: ["", "", "", ""] }]);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [message, setMessage] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");
  const [acknowledgeIrreversible, setAcknowledgeIrreversible] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [classClosed, setClassClosed] = useState(false);
  const [deletionStatus, setDeletionStatus] = useState<string | null>(null);
  const [submittingLessonId, setSubmittingLessonId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [bilingualMode, setBilingualMode] = useState(false);
  const [instructionLanguage, setInstructionLanguage] = useState<"vi" | "en">("vi");

  async function checkClosedStatus() {
    try {
      const response = await fetch("/api/classroom/data?status=1", { cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return false;
      const data = await response.json();
      if (data.classClosed !== true) return false;
      setClassClosed(true);
      setDeletionStatus(data.deletionAudit?.status ?? "verification_failed");
      setMessage(data.deletionAudit?.status === "verified" ? "Việc xóa đã được xác minh." :
        "Lớp đã đóng nhưng bước xác minh xóa chưa hoàn tất. Giáo viên có thể nhập lại mã lớp để thử lại.");
      return true;
    } catch { return false; }
  }

  async function refresh() {
    setLoaded(false);
    setLoadError(false);
    try {
      const [lessonRes, attemptRes] = await Promise.all([fetch("/api/classroom/lessons"), fetch("/api/classroom/attempts")]);
      if (!lessonRes.ok || !attemptRes.ok) {
        if (role === "teacher" && await checkClosedStatus()) return;
        setLoadError(true);
        setMessage("Không thể tải lớp học. Vui lòng đăng nhập lại."); return;
      }
      setLessons((await lessonRes.json()).lessons);
      setDashboard(await attemptRes.json());
    } catch {
      setLoadError(true);
      setMessage("Không thể tải lớp học. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => { if (role) void refresh(); }, [role]);

  async function createLesson() {
    if (createBusy) return;
    setMessage("");
    const invalidInput = Array.from(document.querySelectorAll<HTMLInputElement>("#classroom-create-panel input.classroom-input"))
      .find((input) => !input.value.trim() || !input.checkValidity());
    if (invalidInput) {
      invalidInput.focus();
      setMessage("Điền tên bài, nội dung câu hỏi và đủ bốn lựa chọn trước khi lưu.");
      return;
    }
    const missingAnswerKey = questions.findIndex((question) => !Number.isInteger(question.correctIndex));
    if (missingAnswerKey >= 0) {
      document.querySelector<HTMLInputElement>(`input[name="correct-${missingAnswerKey}"]`)?.focus();
      setMessage(`Chọn đáp án đúng cho câu ${missingAnswerKey + 1} trước khi lưu.`);
      return;
    }
    setCreateBusy(true);
    try {
      const res = await fetch("/api/classroom/lessons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, questions,
        ...(bilingualMode ? { lessonKind: "bilingual-vocabulary", instructionLanguage } : {}) }) });
      if (!res.ok) { setMessage("Không thể tạo bài. Kiểm tra tên bài và mọi câu hỏi."); return; }
      setTitle(""); setQuestions([{ prompt: "", options: ["", "", "", ""] }]);
      setMessage("Đã tạo bài dạy học."); await refresh();
    } catch { setMessage("Không thể tạo bài. Kiểm tra kết nối rồi thử lại."); }
    finally { setCreateBusy(false); }
  }
  async function submit(lesson: Lesson) {
    if (submittingLessonId) return;
    setMessage("");
    const selected = answers[lesson.id] || [];
    if (selected.length !== lesson.questions.length || !Array.from({ length: lesson.questions.length }, (_, i) => selected[i]).every((x) => Number.isInteger(x))) { setMessage("Hãy trả lời đủ các câu."); return; }
    setSubmittingLessonId(lesson.id);
    try {
      const res = await fetch("/api/classroom/attempts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lessonId: lesson.id, answers: selected }) });
      const data = await res.json();
      if (res.status === 409 && data.error === "Class closed") {
        setMessage("Lớp đã đóng, không nhận thêm bài làm.");
        setClassClosed(true);
        return;
      }
      setMessage(res.ok ? `Đã hoàn thành: ${data.score}/${data.total}` :
        res.status === 409 && data.error === "Already completed" ? "Bạn đã hoàn thành bài này." :
        "Chưa lưu được bài. Thử lại sau.");
      await refresh();
    } catch { setMessage("Chưa lưu được bài. Thử lại sau."); }
    finally { setSubmittingLessonId(null); }
  }
  async function deleteStudentRecords() {
    if (!acknowledgeIrreversible || !deletePhrase.startsWith("DELETE ")) {
      setMessage("Xác nhận xóa vĩnh viễn rồi nhập đúng DELETE và mã lớp.");
      return;
    }
    if (!window.confirm("Xóa vĩnh viễn mã học sinh và bài làm của lớp này? Việc này không thể hoàn tác trên website.")) return;
    setDeleteBusy(true);
    try {
      const response = await fetch("/api/classroom/data", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledgeIrreversible, confirm: deletePhrase }),
      });
      if (!response.ok) {
        if (response.status === 500 && await checkClosedStatus()) return;
        setMessage("Chưa xóa được. Kiểm tra mã lớp và thử lại khi lớp đã dừng làm bài."); return;
      }
      const result = await response.json();
      setMessage(`Đã xóa ${result.studentAccountsDeleted} mã học sinh và ${result.attemptsDeleted} bài làm.`);
      setDeletePhrase(""); setAcknowledgeIrreversible(false);
      setClassClosed(true);
      setDeletionStatus("verified");
    } catch { setMessage("Chưa xóa được. Vui lòng thử lại sau."); }
    finally { setDeleteBusy(false); }
  }
  const classStats = dashboard && !loadError ? {
    students: dashboard.students?.length ?? 0,
    lessons: dashboard.lessons.length,
    completed: dashboard.attempts.length,
  } : null;
  if (status === "loading") return <main className="classroom-shell"><div className="classroom-narrow classroom-panel" role="status">Đang tải lớp học…</div></main>;
  if (classClosed) return <main className="classroom-shell"><div className="classroom-narrow classroom-stack"><header><p className="classroom-topline">VietTalk · Lớp học</p><h1 className="classroom-title">Lớp đã đóng</h1></header>
    <p role="status" className="classroom-message">{message} {role === "teacher" ? "Lớp không nhận thêm bài làm. Tài khoản giáo viên vẫn được giữ để quản lý việc xóa." : "Em không thể nộp thêm bài. Hãy liên hệ giáo viên nếu cần hỗ trợ."}</p>
    {deletionStatus !== "verified" && role === "teacher" && <section className="classroom-panel classroom-danger-panel classroom-stack">
      <p>Việc thử lại chỉ xóa các bản ghi còn sót và xác minh kết quả. Không cần tạo bản sao trước khi xóa.</p>
      <label className="classroom-check"><input type="checkbox" checked={acknowledgeIrreversible} onChange={(event) => setAcknowledgeIrreversible(event.target.checked)} /> Tôi xác nhận xóa không thể hoàn tác.</label>
      <label className="classroom-field">Nhập DELETE, dấu cách, rồi mã lớp<input className="classroom-input" value={deletePhrase} onChange={(event) => setDeletePhrase(event.target.value)} autoComplete="off" /></label>
      <button type="button" disabled={deleteBusy || !acknowledgeIrreversible} onClick={() => void deleteStudentRecords()} className="classroom-button classroom-button-danger">{deleteBusy ? "Đang xác minh…" : "Thử lại việc xóa và xác minh"}</button>
    </section>}
    <button type="button" className="classroom-button classroom-button-secondary" onClick={() => void signOut({ callbackUrl: "/classroom/login" })}>Đăng xuất</button></div></main>;
  if (!role) return <main className="classroom-shell"><div className="classroom-narrow classroom-stack"><header><p className="classroom-topline">VietTalk · Lớp học</p><h1 className="classroom-title">Lớp học VietTalk</h1><p className="classroom-lead">Đăng nhập bằng mã giáo viên hoặc học sinh đã cấp.</p></header><Link className="classroom-link-button" href="/classroom/login">Đến trang đăng nhập</Link></div></main>;
  return <main className="classroom-shell"><div className="classroom-container classroom-stack">
    <header className="classroom-header classroom-hero"><div><p className="classroom-topline">VietTalk · Không gian lớp học</p><h1 className="classroom-title">{role === "teacher" ? "Giao bài. Theo dõi. Hỗ trợ." : "Mỗi bài học, một bước tiến."}</h1><p className="classroom-lead">{role === "teacher" ? "Tạo bài học ngắn, xem tiến độ và hỗ trợ từng học sinh trong lớp." : "Chọn một bài, thử sức và xem kết quả đã được lưu."}</p><p className="classroom-lead">{role === "teacher" ? "Giáo viên" : "Học sinh"} · {user?.name || "Mã tài khoản"}</p></div><button type="button" onClick={() => void signOut({ callbackUrl: "/classroom/login" })} className="classroom-button classroom-button-secondary">Đăng xuất</button></header>
    <p className="classroom-note">Chỉ dùng cho dạy học. Bài làm ở đây không phải dữ liệu nghiên cứu DART.</p>
    {role === "teacher" && classStats && <section className="classroom-summary" aria-label="Tổng quan lớp">
      <div className="classroom-summary-item"><strong>{classStats.students}</strong><span>mã học sinh</span></div>
      <div className="classroom-summary-item"><strong>{classStats.lessons}</strong><span>bài đã tạo</span></div>
      <div className="classroom-summary-item"><strong>{classStats.completed}</strong><span>bài đã hoàn thành</span></div>
    </section>}
    {role === "student" && dashboard && !loadError && <section className="classroom-summary" aria-label="Tiến độ của tôi">
      <div className="classroom-summary-item"><strong>{dashboard.attempts.length}/{lessons.length}</strong><span>bài đã hoàn thành</span></div>
      <div className="classroom-summary-item"><strong>{Math.max(0, lessons.length - dashboard.attempts.length)}</strong><span>bài chưa làm</span></div>
    </section>}
    {message && <p role="status" aria-live="polite" className="classroom-message">{message}</p>}
    {!loaded && <p role="status" className="classroom-message">Đang tải bài học và tiến độ…</p>}
    <div className={role === "teacher" ? "classroom-grid classroom-grid-teacher" : "classroom-grid"}>
    {role === "teacher" && <section id="classroom-create-panel" className="classroom-panel classroom-stack" aria-labelledby="create-heading"><div><h2 id="create-heading">Tạo bài trắc nghiệm</h2><p className="classroom-subtitle">Bài ngắn, chấm điểm tự động cho lớp này.</p></div><label className="classroom-field">Tên bài<input required className="classroom-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></label>
      <label className="classroom-check"><input type="checkbox" checked={bilingualMode} onChange={event => setBilingualMode(event.target.checked)} /> Bài từ vựng tiếng Anh có hướng dẫn song ngữ</label>
      {bilingualMode && <><label className="classroom-field">Ngôn ngữ hướng dẫn cho cả lớp<select className="classroom-input" value={instructionLanguage} onChange={event => setInstructionLanguage(event.target.value as "vi" | "en")}><option value="vi">Tiếng Việt</option><option value="en">Tiếng Anh</option></select></label><p className="classroom-note">Giáo viên tự chọn cho bài này. Không phân nhóm ngẫu nhiên, không kích hoạt nghiên cứu. Điền cả hai bản để duyệt nội dung; học sinh chỉ nhận bản đã chọn. Phản hồi chỉ hiện sau khi nộp bài thành công.</p></>}
      {questions.map((q, qi) => <fieldset key={qi} className="classroom-question classroom-stack"><legend className="font-semibold">Câu {qi + 1}</legend><label className="classroom-field">Nội dung câu hỏi{bilingualMode ? " chung bằng tiếng Anh" : ""}<input required className="classroom-input" value={q.prompt} maxLength={300} onChange={(e) => setQuestions((old) => old.map((x, i) => i === qi ? { ...x, prompt: e.target.value } : x))} /></label>
        {bilingualMode && ([ ["targetWord", "Từ/cụm từ đích tiếng Anh", 80], ["instructionVi", "Hướng dẫn tiếng Việt", 300], ["instructionEn", "Hướng dẫn tiếng Anh", 300], ["feedbackVi", "Phản hồi tiếng Việt sau nộp", 300], ["feedbackEn", "Phản hồi tiếng Anh sau nộp", 300] ] as const).map(([key, label, maxLength]) => <label key={key} className="classroom-field">{label}<input required className="classroom-input" maxLength={maxLength} value={q[key] ?? ""} onChange={event => setQuestions(old => old.map((question, index) => index === qi ? { ...question, [key]: event.target.value } : question))} /></label>)}
        <p className="classroom-subtitle">Chọn đáp án đúng ở bên trái mỗi lựa chọn.</p>{q.options.map((option, oi) => <div key={oi} className="classroom-row"><label className="classroom-choice"><input type="radio" name={`correct-${qi}`} checked={q.correctIndex === oi} onChange={() => setQuestions((old) => old.map((x, i) => i === qi ? { ...x, correctIndex: oi } : x))} /><span>Đúng {oi + 1}</span></label><input required className="classroom-input flex-1" aria-label={`Lựa chọn ${oi + 1} của câu ${qi + 1}`} value={option} maxLength={160} placeholder={`Lựa chọn ${oi + 1}`} onChange={(e) => setQuestions((old) => old.map((x, i) => i === qi ? { ...x, options: x.options.map((v, j) => j === oi ? e.target.value : v) } : x))} /></div>)}
        {questions.length > 1 && <button type="button" className="classroom-button classroom-button-secondary" aria-label={`Xóa câu ${qi + 1}`} onClick={() => setQuestions((old) => old.filter((_, index) => index !== qi))}>Xóa câu {qi + 1}</button>}
      </fieldset>)}
      <div className="classroom-row"><button type="button" className="classroom-button classroom-button-secondary" onClick={() => setQuestions((old) => old.length < 20 ? [...old, { prompt: "", options: ["", "", "", ""] }] : old)}>Thêm câu</button><button type="button" disabled={createBusy} className="classroom-button classroom-button-primary" onClick={() => void createLesson()}>{createBusy ? "Đang lưu…" : "Lưu bài"}</button></div></section>}
    {role === "teacher" && <section className="classroom-panel classroom-stack" aria-labelledby="progress-heading"><div><h2 id="progress-heading">Tiến độ lớp</h2><p className="classroom-subtitle">Chỉ giáo viên xem mã học sinh và điểm. Vuốt ngang để xem thêm bài.</p></div>{loadError ? <div className="classroom-stack"><p className="classroom-message classroom-message-error">Chưa tải được tiến độ lớp.</p><div><button type="button" className="classroom-button classroom-button-secondary" onClick={() => void refresh()}>Thử tải lại</button></div></div> : loaded && (!dashboard?.students?.length || !dashboard?.lessons.length) ? <p className="classroom-empty">{!dashboard?.students?.length ? "Chưa có tài khoản học sinh trong lớp." : "Chưa có bài học. Tạo bài đầu tiên để xem tiến độ."}</p> : <div className="classroom-table-wrap" role="region" aria-label="Bảng điểm lớp, dùng phím mũi tên hoặc vuốt ngang để xem thêm bài" tabIndex={0}><table className="classroom-table"><caption className="sr-only">Điểm của từng mã học sinh theo bài học</caption><thead><tr><th scope="col">Mã học sinh</th>{dashboard?.lessons.map((l) => <th scope="col" key={l.id}>{l.title}</th>)}</tr></thead><tbody>{dashboard?.students?.map((student) => <tr key={student.id}><th scope="row">{student.code}</th>{dashboard.lessons.map((lesson) => { const attempt = dashboard.attempts.find((a) => a.studentId === student.id && a.lessonId === lesson.id); return <td key={lesson.id}>{attempt ? `${attempt.score}/${attempt.total}` : "Chưa làm"}</td>; })}</tr>)}</tbody></table></div>}</section>}
    {role === "teacher" && <section className="classroom-panel classroom-danger-panel classroom-stack" aria-labelledby="data-heading">
      <div><h2 id="data-heading">Sao lưu và xóa dữ liệu dạy học</h2><p className="classroom-subtitle">Giáo viên quyết định thời điểm đóng lớp và xóa.</p></div>
      <p>Sao lưu là tùy chọn. File JSON chứa mã học sinh và điểm; chỉ lưu ở nơi được trường cho phép và giới hạn người được xem. Website không tự tải lên Drive.</p>
      <div><a className="classroom-link-button" href="/api/classroom/data" download>Tải bản sao JSON</a></div>
      <hr className="classroom-divider" />
      <p>Sau khi lớp dừng làm bài, có thể xóa vĩnh viễn mã học sinh và bài làm. Bạn không buộc phải tạo bản sao. Lớp sẽ đóng để chặn bài làm mới; bài học và tài khoản giáo viên được giữ lại.</p>
      <label className="classroom-check"><input type="checkbox" checked={acknowledgeIrreversible} onChange={(event) => setAcknowledgeIrreversible(event.target.checked)} /> Tôi hiểu việc xóa không thể hoàn tác trên website và muốn đóng lớp.</label>
      <label className="classroom-field">Nhập DELETE, dấu cách, rồi mã lớp<input className="classroom-input" value={deletePhrase} onChange={(event) => setDeletePhrase(event.target.value)} autoComplete="off" placeholder="DELETE MA-LOP" /></label>
      <div><button type="button" disabled={deleteBusy || !acknowledgeIrreversible} onClick={() => void deleteStudentRecords()} className="classroom-button classroom-button-danger">{deleteBusy ? "Đang xóa…" : "Đóng lớp và xóa dữ liệu học sinh"}</button></div>
    </section>}
    {role === "student" && <section className="classroom-stack" aria-labelledby="my-lessons-heading"><h2 id="my-lessons-heading" className="text-xl font-bold">Bài của tôi</h2>{loadError ? <div className="classroom-stack"><p className="classroom-message classroom-message-error">Chưa tải được bài học.</p><div><button type="button" className="classroom-button classroom-button-secondary" onClick={() => void refresh()}>Thử tải lại</button></div></div> : loaded && <ClassroomLessonLibrary lessons={lessons} attempts={dashboard?.attempts ?? []} answers={answers} submittingLessonId={submittingLessonId}
      onSubmit={lesson => void submit(lesson)} onAnswer={(lessonId, questionIndex, optionIndex) => setAnswers(old => {
        const next = [...(old[lessonId] || [])]; next[questionIndex] = optionIndex;
        return { ...old, [lessonId]: next };
      })} />}</section>}
    </div></div></main>;
}
