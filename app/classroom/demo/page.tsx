"use client";

import { useState } from "react";
import ClassroomLessonLibrary from "@/components/ClassroomLessonLibrary";

// Synthetic interaction only: this component never submits answers, reads a
// learning database or calls AI. The root session provider is independent.
const sampleQuestions = [
  { prompt: "Choose the word for 'thư viện'", options: ["library", "garden", "station", "market"] },
  { prompt: "Complete: I ___ English every day.", options: ["study", "studies", "studying", "studied"] },
];

export default function ClassroomDemoPage() {
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  return <main className="classroom-shell"><div className="classroom-container classroom-stack">
    <header className="classroom-hero">
      <p className="classroom-topline">VietTalk · Bản xem trước lớp học</p>
      <h1 className="classroom-title">Mỗi bài học, một bước tiến.</h1>
      <p className="classroom-lead">Xem cách bài tập, lựa chọn và tiến độ được trình bày trong lớp học VietTalk.</p>
    </header>
      <p className="classroom-note">
        DỮ LIỆU MÔ PHỎNG — chỉ để duyệt giao diện. Chưa có học sinh, bài làm, kết quả nghiên cứu hoặc kết nối database. Có thể chọn bài và thử đáp án trong bộ nhớ trang này; không nộp hoặc lưu dữ liệu.
      </p>
    <section className="classroom-panel classroom-stack" aria-labelledby="interactive-demo-heading">
      <h2 id="interactive-demo-heading">Thử luồng học · dữ liệu giả</h2>
      <ClassroomLessonLibrary previewOnly lessons={[
        { id: "synthetic-school", title: "Từ vựng trường học · bài giả", questions: sampleQuestions },
        { id: "synthetic-routine", title: "Thói quen mỗi ngày · bài giả", questions: [sampleQuestions[1]] },
      ]} attempts={[]} answers={answers} submittingLessonId={null} onSubmit={() => {}}
        onAnswer={(lessonId, questionIndex, optionIndex) => setAnswers(old => {
          const next = [...(old[lessonId] || [])]; next[questionIndex] = optionIndex;
          return { ...old, [lessonId]: next };
        })} />
    </section>
    <div className="classroom-grid classroom-grid-teacher">
      <section id="sample-lesson" className="classroom-panel classroom-stack">
        <div><h2>Góc nhìn giáo viên</h2><p className="classroom-subtitle">Lớp mẫu khối 7 · bài mẫu: Từ vựng trường học</p></div>
        <div className="classroom-table-wrap"><table className="classroom-table"><caption className="sr-only">Điểm mô phỏng của mã học sinh giả</caption>
          <thead><tr><th scope="col">Mã giả · MÔ PHỎNG</th><th scope="col">Điểm mô phỏng</th></tr></thead>
          <tbody><tr><th scope="row">DEMO-01</th><td>2/2</td></tr><tr><th scope="row">DEMO-02</th><td>Chưa làm</td></tr></tbody>
        </table></div><p className="classroom-empty">Trạng thái rỗng: khi chưa có bài học, giáo viên sẽ thấy hướng dẫn tạo bài đầu tiên.</p>
      </section>
      <section className="classroom-panel classroom-stack">
        <div><h2>Góc nhìn học sinh · bài tập mẫu</h2><p className="classroom-subtitle">Chọn một đáp án cho mỗi câu trong bản thật.</p></div>
        {sampleQuestions.map((question, index) => <div className="classroom-question classroom-stack" key={question.prompt}>
          <h3 className="font-semibold">{index + 1}. {question.prompt}</h3>
          {question.options.map((option) => <div className="classroom-choice classroom-demo-choice" key={option}>{option}</div>)}
        </div>)}
        <p className="classroom-empty">Bản xem trước này không nhận câu trả lời và không lưu dữ liệu.</p>
      </section>
      <section className="classroom-panel classroom-danger-panel classroom-stack"><h2>Đóng lớp và xóa dữ liệu</h2>
        <p>Trong bản thật, giáo viên có thể tải file JSON tùy chọn và chủ động đóng lớp, xóa mã học sinh cùng bài làm.</p>
        <p className="classroom-message classroom-message-error">Chỉ minh họa giao diện; bản này không có nút xóa hoặc dữ liệu thật.</p>
      </section>
    </div>
  </div></main>;
}
