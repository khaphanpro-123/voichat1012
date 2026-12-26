"use client";
// app/research/consent/page.tsx
// Participant consent form — step 1 of the enrolment flow.
//
// Flow: consent → pretest (/research/pretest) → enrol (POST /api/research/enrol)
//       → study app (stores participantToken in localStorage)
//
// The consent document is hashed client-side (SHA-256 of the visible text) and
// the hash is sent to the enrol endpoint for audit. The actual hash pre-registered
// in the IRB must match — do NOT change the consent text after pre-registration.
//
// NEVER embed the real condition name here — the page must be condition-blind.

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

// ── Consent document ─────────────────────────────────────────────────────────
// This exact text is hashed and stored in the Participant record.
// Change it only with IRB amendment. Version stamp it if you do.
export const CONSENT_TEXT = `
INFORMED CONSENT — EnglishPal Vocabulary Study (DART-RCT v1.0)

Principal Investigator: [PI name, institution, contact — fill before IRB submission]
Study Duration: 8 weeks + follow-up
IRB Protocol: [Number pending]

PURPOSE
You are invited to participate in a study examining how different spaced-repetition
scheduling algorithms affect English vocabulary learning. Your review sessions will
be recorded and analysed to compare learning outcomes across scheduling conditions.

WHAT YOU WILL DO
• Complete a short vocabulary placement test (≈10 minutes).
• Use the EnglishPal app to study vocabulary for at least 10 minutes per day,
  5 days per week, for 8 weeks.
• Complete a vocabulary posttest at weeks 8 and 10.

DATA COLLECTED
• Vocabulary review events: the word shown, your answer, response time, and the
  scheduling algorithm's decision. No personally identifiable information is
  stored alongside your responses — you are identified only by an anonymous code.
• Pretest and posttest scores.

RISKS & BENEFITS
Risk is minimal. You will invest approximately 10 min/day. Potential benefits
include improved English vocabulary. You will receive access to the full study
results upon completion.

CONFIDENTIALITY
Your data are stored on secured servers and identified only by a participant code.
Your name is never recorded. Data are retained for 5 years per institutional policy.

VOLUNTARY PARTICIPATION
Participation is voluntary. You may withdraw at any time by contacting the PI.
Withdrawal will not affect your relationship with the institution.

CONSENT
By clicking "I Agree" below, you confirm that you have read this form, understand
the study, and voluntarily agree to participate.

Version: DART-RCT-CONSENT-v1.0 | Date: 2026-08-04
`.trim();

// ── Phụ lục người giám hộ (CHỈ cho nhóm vị thành niên) ────────────────────────
// Bản thảo DART-ACIS-RPTS yêu cầu: nhóm 7-9, 11-12, 15-16 cần "thủ tục cho phép
// của người giám hộ và chấp thuận của người chưa thành niên". Đây là PHỤ LỤC
// thêm vào consent gốc — consent gốc giữ nguyên (đã đóng băng cho IRB v1.0).
// ⚠️ Phụ lục này là bản nháp — cần đưa vào hồ sơ IRB/amendment trước khi dùng
//    với người tham gia thật.
export const GUARDIAN_ADDENDUM = `

GUARDIAN PERMISSION ADDENDUM (DART-ACIS-RPTS v0.1 — draft, pending IRB review)

Vì người tham gia dưới 18 tuổi, cần có sự đồng ý của người giám hộ hợp pháp
(bố/mẹ hoặc người được ủy quyền) VÀ sự đồng ý (assent) của chính người học.

Người giám hộ xác nhận:
• Đã đọc và hiểu toàn bộ consent form ở trên thay mặt người học.
• Đồng ý cho người học tham gia nghiên cứu trong suốt thời gian quy định.
• Hiểu rằng người học có thể rút lui bất cứ lúc nào mà không ảnh hưởng đến
  việc học hoặc điểm số.
• Dữ liệu được thu thập chỉ gắn với mã người tham gia ẩn danh, không lưu tên.

Người học (assent) vẫn phải tự đọc, hiểu và bấm "I Agree" — sự đồng ý của
người giám hộ KHÔNG thay thế cho assent của người học.
`.trim();

// ── Assent theo độ tuổi ──────────────────────────────────────────────────────
// Bản thảo yêu cầu "tài liệu tham gia phải dễ hiểu cho từng độ tuổi". Consent
// gốc giữ nguyên văn phong người lớn; mỗi nhóm vị thành niên có thêm một đoạn
// ASSENT viết lại bằng ngôn ngữ đơn giản hơn (song ngữ Việt-Anh). Chỉ áp dụng
// cho nhóm minor — người trưởng thành (18-19) ký consent gốc là đủ.
// ⚠️ Bản nháp — cần rà soát cùng IRB trước khi dùng với người tham gia thật.

const ASSENT_G7_9 = `

ASSENT — dành cho em (7–9 tuổi)

Em đồng ý học từ vựng tiếng Anh trên ứng dụng EnglishPal trong nghiên cứu này.

• Em sẽ học từ mới mỗi ngày, khoảng 10 phút.
• Em có thể bấm "I Agree" nếu em hiểu và em muốn tham gia.
• Nếu em không muốn nữa, em có thể dừng lại bất cứ lúc nào — không sao cả,
  và việc học của em ở trường không bị ảnh hưởng.
• Bố mẹ hoặc người giám hộ của em cũng đã đồng ý cho em tham gia.

Nếu em không hiểu chỗ nào, hãy hỏi bố mẹ hoặc giáo viên trước khi bấm đồng ý.
`.trim();

const ASSENT_G11_12 = `

ASSENT — dành cho em (11–12 tuổi)

Em đồng ý tham gia nghiên cứu học từ vựng tiếng Anh trên ứng dụng EnglishPal.

• Em sẽ ôn từ vựng qua ứng dụng, khoảng 10 phút mỗi ngày, 5 ngày mỗi tuần,
  trong 8 tuần.
• Em sẽ làm bài kiểm tra từ vựng ngắn ở đầu và cuối nghiên cứu.
• Em có thể dừng tham gia bất cứ lúc nào; việc này không ảnh hưởng đến điểm
  số hay việc học của em ở trường.
• Dữ liệu của em được lưu ẩn danh bằng mã người tham gia — không lưu tên em.
• Bố mẹ hoặc người giám hộ của em đã đồng ý cho em tham gia.

Nếu em có câu hỏi, hãy hỏi bố mẹ, giáo viên hoặc người nghiên cứu trước khi
bấm "I Agree".
`.trim();

const ASSENT_G15_16 = `

ASSENT — dành cho em (15–16 tuổi)

Em đồng ý tham gia nghiên cứu về học từ vựng tiếng Anh bằng ứng dụng EnglishPal
và các phương pháp lặp lại ngắt quãng.

• Em sẽ ôn từ vựng qua ứng dụng theo lịch do hệ thống gợi ý, khoảng
  10 phút mỗi ngày trong 8 tuần.
• Em sẽ hoàn thành bài kiểm tra từ vựng đầu vào và đầu ra.
• Em có thể rút lui bất cứ lúc nào mà không ảnh hưởng đến việc học hay điểm
  số ở trường.
• Dữ liệu được lưu ẩn danh theo mã người tham gia; tên em không được ghi lại.
• Bố mẹ hoặc người giám hộ đã đồng ý cho em tham gia nghiên cứu này.

Nếu em có thắc mắc về quyền riêng tư hoặc nội dung nghiên cứu, hãy hỏi
người nghiên cứu trước khi bấm "I Agree".
`.trim();

const ASSENT_BY_GROUP: Record<string, string> = {
  g7_9: ASSENT_G7_9,
  g11_12: ASSENT_G11_12,
  g15_16: ASSENT_G15_16,
};

export const AGE_GROUPS = [
  { id: "g7_9", label: "7–9 tuổi (primary)", minor: true },
  { id: "g11_12", label: "11–12 tuổi (secondary)", minor: true },
  { id: "g15_16", label: "15–16 tuổi (high school)", minor: true },
  { id: "g18_19", label: "18–19 tuổi (undergraduate)", minor: false },
] as const;

export type AgeGroupId = (typeof AGE_GROUPS)[number]["id"];

/** Consent text thực tế hiển thị + hash — phụ thuộc nhóm tuổi. */
export function consentTextFor(ageGroup: AgeGroupId | ""): string {
  const grp = AGE_GROUPS.find((g) => g.id === ageGroup);
  if (!grp) return CONSENT_TEXT;
  if (!grp.minor) return CONSENT_TEXT;
  // Vị thành niên: consent gốc + phụ lục giám hộ + assent theo độ tuổi.
  return `${CONSENT_TEXT}\n\n${GUARDIAN_ADDENDUM}\n\n${ASSENT_BY_GROUP[ageGroup] ?? ""}`.trim();
}

// ── SHA-256 hash (browser SubtleCrypto) ──────────────────────────────────────
async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function ConsentPage() {
  const router = useRouter();
  const [participantCode, setParticipantCode] = useState("");
  const [ageGroup, setAgeGroup] = useState<AgeGroupId | "">("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianRelation, setGuardianRelation] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isMinor = AGE_GROUPS.find((g) => g.id === ageGroup)?.minor ?? false;

  // Warn if already enrolled
  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("participantToken")) {
      router.replace("/research/pretest");
    }
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const code = participantCode.trim().toUpperCase();
    if (!/^P\d{4}$/.test(code)) {
      setError("Participant code must be in the format P0001–P9999.");
      return;
    }
    if (!agreed) {
      setError("You must agree to the consent form to continue.");
      return;
    }
    if (!ageGroup) {
      setError("Please select your age group.");
      return;
    }
    if (isMinor && (!guardianName.trim() || !guardianRelation.trim())) {
      setError(
        "Participants under 18 need a parent/guardian name and relationship.",
      );
      return;
    }

    setSubmitting(true);
    try {
      // Hash the EXACT text shown (consent + guardian addendum for minors) —
      // audit trail phải phản ánh đúng phiên bản người ký đã đọc.
      const text = consentTextFor(ageGroup);
      const hash = await sha256Hex(text);
      // Store code + hash for the pretest page
      localStorage.setItem("pendingParticipantCode", code);
      localStorage.setItem("pendingConsentHash", hash);
      localStorage.setItem("pendingConsentSignedAt", new Date().toISOString());
      localStorage.setItem("pendingAgeGroup", ageGroup);
      if (isMinor) {
        localStorage.setItem("pendingGuardianName", guardianName.trim());
        localStorage.setItem("pendingGuardianRelation", guardianRelation.trim());
      }
      router.push("/research/pretest");
    } catch (err) {
      setError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center py-12 px-4">
      <div className="max-w-2xl w-full bg-white rounded-lg shadow p-8 space-y-6">
        <h1 className="text-2xl font-semibold text-gray-900">
          Research Participation — Consent Form
        </h1>

        {/* Consent text — hash covers exactly what is shown */}
        <div className="border rounded bg-gray-50 p-4 h-72 overflow-y-auto text-sm text-gray-700 whitespace-pre-wrap font-mono leading-relaxed">
          {consentTextFor(ageGroup)}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Age group — bắt buộc theo bản thảo 4 nhóm tuổi */}
          <div>
            <label
              htmlFor="agegroup"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Age group / Nhóm tuổi
            </label>
            <select
              id="agegroup"
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value as AgeGroupId)}
              className="w-full border rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="">— Select / Chọn nhóm tuổi —</option>
              {AGE_GROUPS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                  {g.minor ? " (cần người giám hộ)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Guardian fields — chỉ hiện với nhóm vị thành niên */}
          {isMinor && (
            <div className="border border-amber-200 bg-amber-50 rounded p-4 space-y-3">
              <p className="text-xs font-medium text-amber-800">
                Parent/guardian permission required — người giám hộ cần đọc phụ
                lục ở trên và cung cấp thông tin dưới đây.
              </p>
              <div>
                <label
                  htmlFor="gname"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Parent/guardian full name
                </label>
                <input
                  id="gname"
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="w-full border rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  autoComplete="off"
                />
              </div>
              <div>
                <label
                  htmlFor="grel"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Relationship to participant
                </label>
                <input
                  id="grel"
                  type="text"
                  value={guardianRelation}
                  onChange={(e) => setGuardianRelation(e.target.value)}
                  placeholder="e.g. Mother, Father, Legal guardian"
                  className="w-full border rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  autoComplete="off"
                />
              </div>
            </div>
          )}

          {/* Participant code */}
          <div>
            <label
              htmlFor="pcode"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Your participant code
            </label>
            <input
              id="pcode"
              type="text"
              value={participantCode}
              onChange={(e) => setParticipantCode(e.target.value)}
              placeholder="e.g. P0042"
              className="w-full border rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              maxLength={5}
              autoComplete="off"
              spellCheck={false}
            />
            <p className="text-xs text-gray-500 mt-1">
              Provided by the researcher. Format: P followed by 4 digits.
            </p>
          </div>

          {/* Agree checkbox */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700">
              I have read and understand the consent form above and voluntarily
              agree to participate in this study.
            </span>
          </label>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !agreed}
            className="w-full py-2.5 px-4 bg-blue-600 text-white rounded font-medium text-sm
                       hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {submitting ? "Processing…" : "I Agree — Continue to Placement Test"}
          </button>
        </form>

        <p className="text-xs text-gray-400 text-center">
          DART-RCT v1.0 · Consent hash will be recorded for audit purposes.
        </p>
      </div>
    </div>
  );
}
