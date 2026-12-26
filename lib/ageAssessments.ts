/** Original authored assessment drafts. Server-side keys; no CEFR or validity claim. */
import { createHash } from "crypto";

export type AssessmentStage = "A" | "B" | "C";
export type AssessmentAgeGroup = "g7_9" | "g11_12" | "g15_16" | "g18_19";
export type AssessmentConstruct = "recognition" | "cued_recall" | "productive_use";
export interface AssessmentItem {
  itemId: string; targetId: string; targetWord: string; targetSense: string;
  construct: AssessmentConstruct; materialVersion: string; contextId: string;
  channel: "written_text"; responseMode: "option_id" | "typed_word" | "typed_sentence";
  prompt: string; options?: { id: string; text: string }[];
  answerKey?: string; acceptedResponses?: string[];
  rubric: { version: string; maxPoints: number; criteria: string[]; anchors: string[] };
}
export interface AssessmentForm {
  formId: string; version: string; ageGroup: AssessmentAgeGroup; stage: AssessmentStage;
  purpose: "pretest" | "immediate_posttest" | "delayed_posttest";
  approvalStatus: "pending"; validationStatus: "authored_draft_not_validated";
  instructions: string; support: { language: "vi"; delivery: string; assistanceRule: string; responseAccommodation: string; logRequired: string[] };
  items: AssessmentItem[];
}
export type PublicAssessmentItem = Omit<AssessmentItem, "answerKey" | "acceptedResponses" | "targetSense" | "rubric"> & { rubric: Omit<AssessmentItem["rubric"], "anchors"> };
export type PublicAssessmentForm = Omit<AssessmentForm, "items"> & { formHash: string; items: PublicAssessmentItem[] };
export interface AssessmentSubmission {
  formVersion: string; formHash: string;
  responses: { itemId: string; response: string | null }[];
}
export interface AssessmentScore {
  formId: string; formVersion: string; formHash: string;
  itemScores: { itemId: string; construct: AssessmentConstruct; status: "scored" | "unanswered" | "manual_pending"; points: number | null; maxPoints: number }[];
  subscales: Record<AssessmentConstruct, { points: number | null; maxPoints: number; pending: number }>;
  total: null; totalInterpretation: "No cross-construct composite specified; report subscales separately";
}
const VERSION = "age-assessment-draft@1.0.0";
const GROUPS: AssessmentAgeGroup[] = ["g7_9", "g11_12", "g15_16", "g18_19"];
const STAGES: AssessmentStage[] = ["A", "B", "C"];
type WordDraft = { word: string; sense: string; prompts: [string, string, string]; distractors?: [string, string, string] };
// Same targets and task constructs across stages; alternate authored contexts
// have not been equated psychometrically. No normative age/CEFR classification.
const BANKS: Record<AssessmentAgeGroup, WordDraft[]> = {
  g7_9: [
    { word: "cat", sense: "con mèo", prompts: ["Lan reads the word cat on a pet card. What animal does it name?", "A story says: The cat sleeps by the window. What animal is named?", "A label under a pet photo says cat. What animal does the label name?"], distractors: ["con cá", "con chim", "con ngựa"] },
    { word: "dog", sense: "con chó", prompts: ["Minh sees dog on an animal poster. What does the word mean?", "A book says: The dog runs home. What animal is named?", "A pet sign says dog. What animal does this word name?"], distractors: ["con vịt", "con bò", "con thỏ"] },
    { word: "red", sense: "màu đỏ", prompts: ["Điền một từ tiếng Anh: The ball is ____. (màu đỏ)", "Điền một từ tiếng Anh: My bag is ____. (màu đỏ)", "Điền một từ tiếng Anh: This apple is ____. (màu đỏ)"] },
    { word: "blue", sense: "màu xanh dương", prompts: ["Điền một từ tiếng Anh: The cup is ____. (màu xanh dương)", "Điền một từ tiếng Anh: My hat is ____. (màu xanh dương)", "Điền một từ tiếng Anh: The kite is ____. (màu xanh dương)"] },
    { word: "jump", sense: "nhảy lên khỏi mặt đất bằng chân", prompts: ["Dùng từ jump viết một câu ngắn về một trò chơi ở sân trường.", "Dùng từ jump viết một câu ngắn về bạn nhỏ ở công viên.", "Dùng từ jump viết một câu ngắn về một con vật trong vườn."] },
    { word: "sit", sense: "ngồi", prompts: ["Dùng từ sit viết một câu ngắn về chỗ ngồi trong lớp.", "Dùng từ sit viết một câu ngắn về lúc nghỉ ở công viên.", "Dùng từ sit viết một câu ngắn về bữa ăn ở nhà."] },
  ],
  g11_12: [
    { word: "river", sense: "dòng sông", prompts: ["The class walks beside a river. In this sentence, river means:", "A bridge crosses the river near a village. River means:", "The boat moves along the river. Here river means:"], distractors: ["một ngọn đồi", "một con đường", "một đám mây"] },
    { word: "garden", sense: "khu vườn trồng cây hoặc hoa", prompts: ["They grow flowers in a garden. Garden means:", "We water plants in the school garden. Garden means:", "There are vegetables in my grandmother's garden. Garden means:"], distractors: ["nhà bếp", "bãi đỗ xe", "phòng đọc sách"] },
    { word: "borrow", sense: "mượn và sẽ trả lại", prompts: ["Điền từ tiếng Anh nghĩa là mượn: May I ____ your ruler? I will return it.", "Điền từ tiếng Anh nghĩa là mượn: Can we ____ a ball and give it back after lunch?", "Điền từ tiếng Anh nghĩa là mượn: I need to ____ a library book and return it next week."] },
    { word: "carry", sense: "mang hoặc xách vật từ nơi này sang nơi khác", prompts: ["Điền từ nghĩa là mang/xách: Please ____ these boxes to the classroom.", "Điền từ nghĩa là mang/xách: Can you ____ this bag from the gate to the office?", "Điền từ nghĩa là mang/xách: We will ____ the chairs into the hall."] },
    { word: "helpful", sense: "sẵn lòng hoặc có ích trong việc giúp đỡ", prompts: ["Use helpful in one sentence about a classmate lending school supplies.", "Use helpful in one sentence about a neighbour showing someone the way.", "Use helpful in one sentence about a friend explaining a game."] },
    { word: "quiet", sense: "yên tĩnh, ít tiếng ồn", prompts: ["Use quiet in one sentence about a place to read.", "Use quiet in one sentence about a room where someone is sleeping.", "Use quiet in one sentence about a place to study."] },
  ],
  g15_16: [
    { word: "protect", sense: "bảo vệ khỏi nguy hại", prompts: ["Trees can protect soil from heavy rain. Protect means:", "A helmet can protect a cyclist's head. Protect means:", "A cover can protect a phone from scratches. Protect means:"], distractors: ["làm cho nguy hiểm hơn", "đo chính xác", "chuyển sang nơi khác"] },
    { word: "reduce", sense: "làm giảm số lượng hoặc mức độ", prompts: ["The class plans to reduce paper waste. Reduce means:", "The town wants to reduce traffic noise. Reduce means:", "We aim to reduce the amount of unused food. Reduce means:"], distractors: ["làm tăng lên", "giữ nguyên hoàn toàn", "chia thành nhóm"] },
    { word: "compare", sense: "so sánh để nhận ra điểm giống và khác", prompts: ["Điền động từ nghĩa là so sánh: ____ the two timetables to find their differences.", "Điền động từ nghĩa là so sánh: ____ these two reports to see how their findings differ.", "Điền động từ nghĩa là so sánh: ____ the two routes before choosing the shorter one."] },
    { word: "suggest", sense: "đề xuất một ý tưởng để cân nhắc", prompts: ["Điền động từ nghĩa là đề xuất: Please ____ an activity for our class trip.", "Điền động từ nghĩa là đề xuất: Can you ____ a way to save water at school?", "Điền động từ nghĩa là đề xuất: Please ____ a topic for the next club meeting."] },
    { word: "reliable", sense: "đáng tin cậy, có thể trông cậy", prompts: ["Use reliable in one sentence explaining why you trust a source for a school report.", "Use reliable in one sentence explaining why you can depend on a teammate.", "Use reliable in one sentence explaining why a tool can be trusted for repeated measurements."] },
    { word: "aware", sense: "biết hoặc nhận thức về một điều", prompts: ["Use aware in one sentence about students knowing a school safety risk.", "Use aware in one sentence about people knowing a local environmental problem.", "Use aware in one sentence about a team knowing a deadline has changed."] },
  ],
  g18_19: [
    { word: "evaluate", sense: "đánh giá chất lượng hoặc giá trị dựa trên tiêu chí", prompts: ["The team will evaluate a study's methods. Evaluate means:", "The panel will evaluate project proposals using a checklist. Evaluate means:", "The reviewers evaluate the quality of evidence. Evaluate means:"], distractors: ["sao chép nguyên văn", "che giấu thông tin", "sắp xếp theo bảng chữ cái"] },
    { word: "justify", sense: "đưa ra lý do hoặc bằng chứng để bảo vệ một lựa chọn", prompts: ["Students must justify their choice of method. Justify means:", "The researcher must justify excluding a record. Justify means:", "The team must justify its proposed budget. Justify means:"], distractors: ["thay đổi mà không giải thích", "đếm số lần xuất hiện", "tóm tắt bằng một từ"] },
    { word: "allocate", sense: "phân bổ nguồn lực cho một mục đích", prompts: ["Điền động từ nghĩa là phân bổ: We must ____ funds to each project before work begins.", "Điền động từ nghĩa là phân bổ: The organiser will ____ time to each presentation.", "Điền động từ nghĩa là phân bổ: The manager must ____ staff to the new teams."] },
    { word: "maintain", sense: "duy trì một trạng thái hoặc mức độ", prompts: ["Điền động từ nghĩa là duy trì: We need to ____ a stable room temperature.", "Điền động từ nghĩa là duy trì: The team aims to ____ regular communication throughout the project.", "Điền động từ nghĩa là duy trì: Careful checks help ____ consistent data quality."] },
    { word: "plausible", sense: "có vẻ hợp lý hoặc có thể đúng", prompts: ["Use plausible in one sentence about an explanation for an unexpected survey pattern.", "Use plausible in one sentence about a reason for a timetable change.", "Use plausible in one sentence about an explanation for a technical failure."] },
    { word: "consistent", sense: "nhất quán hoặc ổn định qua các lần", prompts: ["Use consistent in one sentence about measurements repeated under the same conditions.", "Use consistent in one sentence about applying the same marking criteria to several assignments.", "Use consistent in one sentence about behaviour observed across several meetings."] },
  ],
};

export function getAgeAssessment(ageGroup: AssessmentAgeGroup, stage: AssessmentStage): AssessmentForm {
  if (!GROUPS.includes(ageGroup) || !STAGES.includes(stage)) throw new Error("Unknown assessment age group or stage");
  const index = STAGES.indexOf(stage);
  return {
    formId: `${ageGroup}-${stage}`, version: VERSION, ageGroup, stage,
    purpose: (["pretest", "immediate_posttest", "delayed_posttest"] as const)[index],
    approvalStatus: "pending", validationStatus: "authored_draft_not_validated",
    instructions: "Làm từng câu bằng kiến thức hiện có. Không dùng từ điển, AI hoặc bạn học. Có thể chọn bỏ trống. Bài này chưa cung cấp đáp án hoặc phản hồi đúng/sai.",
    support: { language: "vi", delivery: ageGroup === "g7_9" ? "Câu dẫn ngắn; giáo viên hướng dẫn cách thao tác bằng ví dụ ngoài bộ từ trước bài đo." : "Hướng dẫn tiếng Việt; câu hỏi viết theo ngữ cảnh học tập.",
      assistanceRule: "Chỉ hỗ trợ thao tác; không giải nghĩa từ đích, gợi đáp án hoặc sửa câu trả lời. Ghi mọi hỗ trợ ngoài quy tắc.",
      responseAccommodation: "Bản hiện tại chỉ hỗ trợ nhập chữ. Nếu cần nói, tranh hoặc người ghi hộ, tạo và duyệt phiên bản riêng; không coi tương đương với bản viết.",
      logRequired: ["instructionLanguage", "assistanceProvided", "presentationChannel", "responseMode", "startedAt", "submittedAt", "formHash"] },
    items: BANKS[ageGroup].map((entry, i) => {
      const construct: AssessmentConstruct = i < 2 ? "recognition" : i < 4 ? "cued_recall" : "productive_use";
      const answerIndex = (i + index) % 4;
      const options = entry.distractors ? [...entry.distractors] : [];
      if (entry.distractors) options.splice(answerIndex, 0, entry.sense);
      return { itemId: `${ageGroup}-${stage}-${i + 1}`, targetId: `${ageGroup}-word-${i + 1}`,
        targetWord: entry.word, targetSense: entry.sense, construct, materialVersion: VERSION,
        contextId: `${ageGroup}-${stage}-context-${i + 1}`, channel: "written_text",
        responseMode: construct === "recognition" ? "option_id" : construct === "cued_recall" ? "typed_word" : "typed_sentence",
        prompt: entry.prompts[index], ...(entry.distractors ? { options: options.map((text, j) => ({ id: `o${j + 1}`, text })), answerKey: `o${answerIndex + 1}` } : {}),
        ...(construct === "cued_recall" ? { acceptedResponses: [entry.word] } : {}),
        rubric: construct === "productive_use" ? { version: "word-use-human@1-draft", maxPoints: 8,
          criteria: ["Form 0–2", "Target meaning 0–2", "Grammatical/collocational use 0–2", "Context fit 0–2"],
          anchors: ["0: missing or incorrect target evidence", "1: partial or ambiguous evidence", "2: clear evidence for the dimension; human raters must calibrate age-specific examples"] }
          : { version: "exact-key@1-draft", maxPoints: 1, criteria: ["Đáp án đã duyệt: 1; sai hoặc bỏ trống: 0"], anchors: [entry.sense] },
      };
    }),
  };
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  return JSON.stringify(value);
}
export function hashAssessmentForm(form: AssessmentForm): string { return createHash("sha256").update(stable(form), "utf8").digest("hex"); }

export function publicAssessmentForm(form: AssessmentForm): PublicAssessmentForm {
  const { items, ...metadata } = form;
  return { ...metadata, formHash: hashAssessmentForm(form), items: items.map(item => {
    const { answerKey: _key, acceptedResponses: _accepted, targetSense: _sense, rubric, ...shown } = item;
    // Hide targetWord for cued recall: it is the answer. Productive prompts
    // explicitly name their target; recognition already presents the word.
    const { anchors: _anchors, ...publicRubric } = rubric;
    return { ...shown, targetWord: item.construct === "cued_recall" ? "" : shown.targetWord, rubric: publicRubric };
  }) };
}

function exactKeys(value: object, allowed: string[]) { if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error("Unknown submission field"); }
export function scoreAssessment(form: AssessmentForm, submission: AssessmentSubmission): AssessmentScore {
  if (!submission || typeof submission !== "object") throw new Error("Invalid submission");
  exactKeys(submission, ["formVersion", "formHash", "responses"]);
  const formHash = hashAssessmentForm(form);
  if (submission.formVersion !== form.version || submission.formHash !== formHash) throw new Error("Assessment version/hash mismatch");
  if (!Array.isArray(submission.responses) || submission.responses.length !== form.items.length) throw new Error("All items required; use null for unanswered");
  const values = new Map<string, string | null>();
  for (const row of submission.responses) {
    if (!row || typeof row !== "object") throw new Error("Invalid response row");
    exactKeys(row, ["itemId", "response"]);
    if (!form.items.some(item => item.itemId === row.itemId) || values.has(row.itemId)) throw new Error("Unknown or duplicate item");
    if (row.response !== null && (typeof row.response !== "string" || row.response.length > 4000)) throw new Error("Invalid response");
    values.set(row.itemId, row.response);
  }
  const itemScores = form.items.map(item => {
    const response = values.get(item.itemId)!;
    if (response === null) return { itemId: item.itemId, construct: item.construct, status: "unanswered" as const, points: 0, maxPoints: item.rubric.maxPoints };
    if (!response.trim()) throw new Error("Use null to record an unanswered item");
    if (item.construct === "productive_use") return { itemId: item.itemId, construct: item.construct, status: "manual_pending" as const, points: null, maxPoints: item.rubric.maxPoints };
    if (item.construct === "recognition" && !item.options?.some(o => o.id === response)) throw new Error("Unknown option");
    const correct = item.construct === "recognition" ? response === item.answerKey : item.acceptedResponses!.includes(response.normalize("NFKC").trim().toLowerCase());
    return { itemId: item.itemId, construct: item.construct, status: "scored" as const, points: correct ? 1 : 0, maxPoints: 1 };
  });
  const subscales = {} as AssessmentScore["subscales"];
  for (const construct of ["recognition", "cued_recall", "productive_use"] as const) {
    const scores = itemScores.filter(item => item.construct === construct);
    const pending = scores.filter(item => item.status === "manual_pending").length;
    subscales[construct] = { points: pending ? null : scores.reduce((sum, item) => sum + (item.points ?? 0), 0), maxPoints: scores.reduce((sum, item) => sum + item.maxPoints, 0), pending };
  }
  return { formId: form.formId, formVersion: form.version, formHash, itemScores, subscales,
    total: null, totalInterpretation: "No cross-construct composite specified; report subscales separately" };
}
