"use client";

import { useEffect, useRef, useState } from "react";

type Lesson = { id: string; title: string; instructionLanguage?: "vi" | "en"; questions: { prompt: string; options: string[]; targetWord?: string; instruction?: string; feedback?: string }[] };
type Props = {
  lessons: Lesson[];
  attempts: { lessonId: string; score: number; total: number }[];
  answers: Record<string, number[]>;
  onAnswer: (lessonId: string, questionIndex: number, optionIndex: number) => void;
  onSubmit: (lesson: Lesson) => void;
  submittingLessonId: string | null;
  previewOnly?: boolean;
};

export default function ClassroomLessonLibrary({ lessons, attempts, answers, onAnswer, onSubmit, submittingLessonId, previewOnly = false }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<string | null>(null);
  const cardButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    if (selectedId) { setQuestionIndex(0); heading.current?.focus(); }
    else if (returnTo.current) {
      (cardButtons.current[returnTo.current] ?? catalogHeading.current)?.focus();
      returnTo.current = null;
    }
  }, [selectedId]);
  const selected = lessons.find(lesson => lesson.id === selectedId);
  const completed = (lessonId: string) => attempts.find(attempt => attempt.lessonId === lessonId);
  const filtered = lessons.filter(lesson => lesson.title.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")) &&
    (filter === "all" || (filter === "done" ? Boolean(completed(lesson.id)) : !completed(lesson.id))));
  const selectedAttempt = selected ? completed(selected.id) : undefined;
  const answered = selected ? (answers[selected.id] || []).filter(Number.isInteger).length : 0;

  if (selected) return <article className="classroom-panel classroom-stack">
    <button type="button" className="classroom-button classroom-button-secondary classroom-back" disabled={submittingLessonId !== null} onClick={() => { returnTo.current = selected.id; setSelectedId(null); }}>← Danh sách bài học</button>
    <div><p className="classroom-topline">{selectedAttempt ? "Đã hoàn thành" : "Đang luyện tập"}</p>
      <h3 ref={heading} tabIndex={-1} className="classroom-lesson-title">{selected.title}</h3>
      {selected.instructionLanguage && <p className="classroom-subtitle">{selected.instructionLanguage === "en" ? "English instructions · chosen by your teacher" : "Hướng dẫn tiếng Việt · giáo viên đã chọn"}</p>}
      <p className="classroom-subtitle">{selected.questions.length} câu hỏi · {previewOnly ? "Bản minh họa, không nộp bài" : "Mỗi bài được nộp một lần"}</p></div>
    {selectedAttempt ? <div className="classroom-note"><strong>Đã lưu bài hoàn thành: {selectedAttempt.score}/{selectedAttempt.total}.</strong><p>Đây là điểm bài tập dạy học, không phải kết quả nghiên cứu.</p>{selected.questions.map((question, index) => question.feedback && <p key={index} lang={selected.instructionLanguage}>{index + 1}. {question.feedback}</p>)}</div> : <>
      <div className="classroom-answer-progress"><span>Đã chọn {answered}/{selected.questions.length} câu</span><progress value={answered} max={selected.questions.length} aria-label="Số câu đã chọn đáp án" /></div>
      <p className="classroom-note">Đọc câu hỏi, chọn một đáp án rồi bấm “Câu tiếp”. Em có thể nhờ giáo viên đọc câu hỏi cùng em.</p>
      {selected.questions.slice(questionIndex, questionIndex + 1).map((question) => { const index = questionIndex; return <fieldset key={`${selected.id}-${index}`} className="classroom-question classroom-stack" disabled={submittingLessonId !== null}>
        <legend className="font-semibold">{index + 1}. {question.prompt}</legend>
        {question.instruction && <p lang={selected.instructionLanguage} className="classroom-note">{question.instruction}</p>}
        {question.options.map((option, optionIndex) => <label key={optionIndex} className="classroom-choice">
          <input type="radio" name={`${selected.id}-${index}`} checked={answers[selected.id]?.[index] === optionIndex}
            onChange={() => onAnswer(selected.id, index, optionIndex)} /><span>{option}</span>
        </label>)}
      </fieldset>; })}
      <div className="classroom-row" aria-label="Chuyển câu hỏi">
        <button type="button" className="classroom-button classroom-button-secondary" disabled={questionIndex === 0 || submittingLessonId !== null} onClick={() => setQuestionIndex(index => index - 1)}>← Câu trước</button>
        <span role="status">Câu {questionIndex + 1}/{selected.questions.length}</span>
        <button type="button" className="classroom-button classroom-button-primary" disabled={questionIndex >= selected.questions.length - 1 || !Number.isInteger(answers[selected.id]?.[questionIndex]) || submittingLessonId !== null} onClick={() => setQuestionIndex(index => index + 1)}>Câu tiếp →</button>
      </div>
      <p className="classroom-subtitle">{previewOnly ? "Bản minh họa: lựa chọn chỉ ở trong bộ nhớ trang này. Không có nộp bài, chấm điểm hoặc lưu dữ liệu." : "Đối chiếu các lựa chọn trước khi nộp. Kết quả chỉ được xác nhận sau khi máy chủ lưu thành công."}</p>
      {!previewOnly && questionIndex === selected.questions.length - 1 && <button type="button" disabled={submittingLessonId !== null || answered !== selected.questions.length} className="classroom-button classroom-button-primary" onClick={() => onSubmit(selected)}>{submittingLessonId === selected.id ? "Đang xác nhận bài nộp…" : "Nộp bài và xem kết quả"}</button>}
    </>}
  </article>;

  return <div className="classroom-stack">
    <h3 ref={catalogHeading} tabIndex={-1} className="sr-only">Danh sách bài học của em</h3>
    <div className="classroom-catalog-toolbar">
      <label className="classroom-field">Tìm bài của em<input type="search" className="classroom-input" placeholder="Nhập tên bài học…" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="classroom-row" role="group" aria-label="Lọc theo trạng thái bài học">
        {[["all", "Tất cả"], ["todo", "Chưa làm"], ["done", "Đã hoàn thành"]].map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
          className={`classroom-button ${filter === value ? "classroom-button-primary" : "classroom-button-secondary"}`} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
    </div>
    <p role="status" className="classroom-subtitle">{filtered.length} bài phù hợp trong {lessons.length} bài giáo viên đã giao</p>
    {!filtered.length ? <div className="classroom-empty"><p>{lessons.length ? "Không có bài phù hợp với tìm kiếm và trạng thái này." : "Giáo viên chưa giao bài. Em có thể quay lại sau."}</p>
      {lessons.length > 0 && <button type="button" className="classroom-button classroom-button-secondary" onClick={() => { setQuery(""); setFilter("all"); }}>Xem tất cả bài học</button>}</div> :
      <div className="classroom-lesson-catalog">{filtered.map((lesson, index) => {
        const attempt = completed(lesson.id);
        const draftCount = (answers[lesson.id] || []).filter(Number.isInteger).length;
        return <article className="classroom-panel classroom-lesson-card" key={lesson.id}>
          <div className="classroom-card-band"><span>Bài học</span><span>{String(index + 1).padStart(2, "0")}</span></div>
          <div className="classroom-stack classroom-card-body"><span className={`classroom-pill ${attempt ? "classroom-pill-complete" : ""}`}>{attempt ? "Đã hoàn thành" : draftCount ? "Đang làm trong phiên này" : "Chưa làm"}</span>
            <h3 className="classroom-lesson-title">{lesson.title}</h3><p className="classroom-subtitle">{lesson.questions.length} câu hỏi{attempt ? ` · Điểm đã lưu: ${attempt.score}/${attempt.total}` : " · Trắc nghiệm"}</p>
            <button ref={element => { cardButtons.current[lesson.id] = element; }} type="button" className={`classroom-button ${attempt ? "classroom-button-secondary" : "classroom-button-primary"}`} onClick={() => setSelectedId(lesson.id)}>{attempt ? "Xem kết quả" : draftCount ? "Tiếp tục bài" : "Bắt đầu bài"}</button>
          </div>
        </article>;
      })}</div>}
  </div>;
}
