"use client";

import { useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";

const questions = [
  "Tôi muốn dùng tiếng Anh tốt hơn trong bài học ở trường.",
  "Tôi thường nhớ được từ mới sau vài ngày.",
  "Tôi muốn luyện dùng từ mới trong câu của mình.",
  "Tôi thấy dễ hỏi giáo viên khi chưa hiểu một từ.",
  "Tôi thích được ôn lại những từ mình đã học.",
];

export default function SurveyPage() {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const complete = questions.every((_, index) => answers[index] !== undefined);

  return (
    <DashboardLayout>
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-gray-900 to-zinc-900 p-4 md:p-8 text-white">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold mb-2">Khảo sát nhu cầu học tiếng Anh</h1>
            <p className="text-white/80">Bản thử dành cho lớp 6–9. Câu trả lời chỉ hiển thị trong trang này và không được gửi hoặc lưu. Đây không phải thang đo nghiên cứu đã được kiểm định.</p>
          </div>
          <div className="space-y-4">
            {questions.map((question, index) => (
              <fieldset key={question} className="rounded-xl border border-white/20 p-4">
                <legend className="font-medium px-1">{index + 1}. {question}</legend>
                <div className="flex flex-wrap gap-4 mt-3">
                  {[[1, "Không đúng với em"], [2, "Chưa chắc"], [3, "Đúng với em"]].map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name={`question-${index}`} value={value} checked={answers[index] === value} onChange={() => setAnswers(current => ({ ...current, [index]: Number(value) }))} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <p aria-live="polite" className="text-white/80">{complete ? "Cảm ơn em. Đây là bản thử; câu trả lời sẽ mất khi rời trang." : `Đã trả lời ${Object.keys(answers).length}/${questions.length} câu.`}</p>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
