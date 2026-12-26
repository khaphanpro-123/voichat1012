"use client";

/**
 * ReviewCard — thẻ luyện truy hồi dùng chung cho flow nghiên cứu.
 *
 * Nguồn thiết kế: research/mockups/review_ui_v1.html (UI_REDESIGN_SPEC v1 —
 * chờ PI + supervisor ký trước khi freeze, xem RESEARCH_STATUS_MATRIX §4).
 *
 * Blinding (D-002): component KHÔNG hiển thị tên retrievalType (MCQ/Cloze/…)
 * hay tên điều kiện thí nghiệm — chỉ render prompt + widget trả lời.
 *
 * Hỗ trợ đủ 4 dạng retrievalType d ∈ {0,1,2,3}:
 *   0 MCQ recognition      → lưới options, click là submit
 *   1 Cloze                → input 1 dòng
 *   2 ConstrainedGen       → input 1 dòng + gợi ý rubric ngắn
 *   3 Paraphrase           → textarea nhiều dòng
 */

import { useState } from "react";

export type ReviewRetrievalType = 0 | 1 | 2 | 3;

export interface ReviewCardProps {
  /** Số thứ tự câu trong phiên (1-based) — hiển thị "Câu hỏi N". */
  index: number;
  /** Tổng số câu — hiển thị "N / total". */
  total?: number;
  /** Prompt hiển thị cho người học (đã render sẵn phía server/client). */
  prompt: string;
  retrievalType: ReviewRetrievalType;
  /** Chỉ cần cho d=0. Tuyệt đối không truyền correctIndex — blinding. */
  options?: string[];
  /** Callback khi người học nộp đáp án (text thô, chấm điểm ở caller). */
  onAnswer: (answerText: string) => void;
  /** Khóa input sau khi đã nộp (tránh double-submit). */
  disabled?: boolean;
}

const PALETTE = {
  grayText: "#4b4b4b",
  grayBorder: "#e5e5e5",
  grayLight: "#f7f7f7",
  blue: "#1cb0f6",
  blueDark: "#0a91d3",
  blueLight: "#ddf4ff",
  green: "#58cc02",
  greenDark: "#58a700",
  greenLight: "#d7ffb8",
};

function Placeholder({ type }: { type: ReviewRetrievalType }) {
  switch (type) {
    case 1:
      return "Điền từ vào chỗ trống…";
    case 2:
      return "Viết 1 câu ngắn dùng từ này…";
    case 3:
      return "Viết lại đoạn văn bằng lời của bạn (2–3 câu)…";
    default:
      return "Nhập đáp án…";
  }
}

export default function ReviewCard({
  index,
  total,
  prompt,
  retrievalType,
  options,
  onAnswer,
  disabled = false,
}: ReviewCardProps) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const submitted = picked !== null || disabled;

  // d=0 — MCQ: click option → submit ngay
  if (retrievalType === 0 && options && options.length > 0) {
    return (
      <div
        className="rounded-3xl p-6"
        style={{ background: "white", border: `2px solid ${PALETTE.grayBorder}` }}
      >
        <CardHeader index={index} total={total} />
        <div
          className="text-xl font-bold mb-6 leading-relaxed"
          style={{ color: PALETTE.grayText }}
        >
          {prompt}
        </div>
        <div className="space-y-3">
          {options.map((opt, i) => {
            const isPicked = picked === opt;
            return (
              <button
                key={i}
                type="button"
                disabled={submitted}
                onClick={() => {
                  setPicked(opt);
                  onAnswer(opt);
                }}
                className="w-full text-left rounded-2xl p-4 transition-all hover:scale-[1.01] disabled:hover:scale-100"
                style={{
                  background: isPicked ? PALETTE.blueLight : "white",
                  border: `2px solid ${isPicked ? PALETTE.blue : PALETTE.grayBorder}`,
                  boxShadow: `0 3px 0 ${isPicked ? PALETTE.blueDark : PALETTE.grayBorder}`,
                }}
              >
                <span
                  className="font-mono text-xs mr-3"
                  style={{ color: PALETTE.grayText, opacity: 0.5 }}
                >
                  {String.fromCharCode(65 + i)}.
                </span>
                <span className="text-base font-medium" style={{ color: PALETTE.grayText }}>
                  {opt}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // d=1/2/3 — text answer
  const isLong = retrievalType === 3;
  return (
    <div
      className="rounded-3xl p-6"
      style={{ background: "white", border: `2px solid ${PALETTE.grayBorder}` }}
    >
      <CardHeader index={index} total={total} />
      <div
        className="text-xl font-bold mb-6 leading-relaxed"
        style={{ color: PALETTE.grayText }}
      >
        {prompt}
      </div>
      {isLong ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={Placeholder({ type: retrievalType })}
          rows={5}
          disabled={submitted}
          className="w-full rounded-2xl px-4 py-3 text-base"
          style={{ border: `2px solid ${PALETTE.grayBorder}`, background: "white" }}
        />
      ) : (
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={Placeholder({ type: retrievalType })}
          disabled={submitted}
          className="w-full rounded-2xl px-4 py-3 text-lg"
          style={{ border: `2px solid ${PALETTE.grayBorder}`, background: "white" }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim() && !submitted) onAnswer(text.trim());
          }}
        />
      )}
      <div className="mt-4 text-right">
        <button
          type="button"
          disabled={!text.trim() || submitted}
          onClick={() => onAnswer(text.trim())}
          className="text-base font-bold uppercase tracking-wide rounded-2xl px-6 py-3 transition-all active:translate-y-1 disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            background: PALETTE.green,
            color: "white",
            boxShadow: `0 4px 0 ${PALETTE.greenDark}`,
            border: `2px solid ${PALETTE.greenDark}`,
          }}
        >
          Nộp
        </button>
      </div>
    </div>
  );
}

function CardHeader({ index, total }: { index: number; total?: number }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <div
        className="text-xs uppercase font-bold tracking-wide"
        style={{ color: PALETTE.grayText, opacity: 0.6 }}
      >
        Câu hỏi {index}
        {total ? ` / ${total}` : ""}
      </div>
    </div>
  );
}
