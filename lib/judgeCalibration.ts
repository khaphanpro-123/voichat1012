/** Browser-local calibration. This mirrors research/judge_icc.py's ICC formula. */
export const DIMENSIONS = ["form", "meaning", "use", "contextFit"] as const;
export type Dimension = typeof DIMENSIONS[number];
export type Scores = Record<Dimension, number>;
export type CalibrationItem = { testResultId: string; itemId: string; prompt: string; response: string; targetWord?: string };
export type Manifest = { rubricVersion: string; frozenAt: string; items: CalibrationItem[] };
export type Rating = { testResultId: string; itemId: string; rubric: Scores; totalScore: number };
export type TeacherFile = { judgeId: string; rubricVersion: string; ratings: Rating[] };
export type LlmRow = Rating & { judgeType: "llm"; judgeId: string; isCalibrationItem: true; rubricVersion?: string };

const key = (r: { testResultId: string; itemId: string }) => `${r.testResultId}\u0000${r.itemId}`;

function checkedScores(r: Rating): number {
  if (!r.rubric || DIMENSIONS.some((d) => !Number.isInteger(r.rubric[d]) || r.rubric[d] < 0 || r.rubric[d] > 2)) {
    throw new Error("Rubric cần đúng 4 điểm nguyên từ 0 đến 2.");
  }
  const total = DIMENSIONS.reduce((sum, d) => sum + r.rubric[d], 0);
  if (r.totalScore !== total) throw new Error("Tổng điểm không khớp rubric.");
  return total;
}

/** ICC(2,1): two-way random absolute agreement, single measure formula. */
export function icc21(rows: number[][]): number {
  const n = rows.length, k = rows[0]?.length ?? 0;
  if (n < 2 || k < 2 || rows.some((r) => r.length !== k || r.some((v) => !Number.isFinite(v)))) {
    throw new Error("ICC cần ít nhất hai mục, hai cột điểm đầy đủ.");
  }
  const grand = rows.flat().reduce((a, b) => a + b, 0) / (n * k);
  const target = rows.map((r) => r.reduce((a, b) => a + b, 0) / k);
  const rater = Array.from({ length: k }, (_, j) => rows.reduce((a, r) => a + r[j], 0) / n);
  const msTarget = k * target.reduce((a, x) => a + (x - grand) ** 2, 0) / (n - 1);
  const msRater = n * rater.reduce((a, x) => a + (x - grand) ** 2, 0) / (k - 1);
  const msError = rows.reduce((a, r, i) => a + r.reduce((b, x, j) => b + (x - target[i] - rater[j] + grand) ** 2, 0), 0) / ((n - 1) * (k - 1));
  const denominator = msTarget + (k - 1) * msError + k * (msRater - msError) / n;
  if (Math.abs(denominator) < 1e-12) throw new Error("Không có phương sai đủ để tính ICC.");
  return (msTarget - msError) / denominator;
}

export function analyseCalibration(manifest: Manifest, a: TeacherFile, b: TeacherFile, llmRows: LlmRow[], minimum = 40, threshold = 0.70) {
  if (!Number.isInteger(minimum) || minimum < 2 || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error("Ngưỡng hiệu chuẩn không hợp lệ.");
  }
  if (!manifest?.rubricVersion || !manifest?.frozenAt || !Array.isArray(manifest.items) || !manifest.items.length) {
    throw new Error("Cần manifest có phiên bản rubric, thời điểm khóa và danh sách mục.");
  }
  if (!a?.judgeId || !b?.judgeId || a.judgeId.startsWith("llm:") || b.judgeId.startsWith("llm:") || a.judgeId === b.judgeId || a.rubricVersion !== manifest.rubricVersion || b.rubricVersion !== manifest.rubricVersion) {
    throw new Error("Cần hai giáo viên khác nhau dùng đúng phiên bản rubric.");
  }
  const itemKeys = manifest.items.map(key);
  const expected = new Set(itemKeys);
  if (expected.size !== itemKeys.length) throw new Error("Manifest có mục trùng.");
  function mapRatings(rows: Rating[], label: string) {
    const out = new Map<string, Rating>();
    for (const row of rows) {
      const id = key(row);
      if (!expected.has(id) || out.has(id)) throw new Error(`${label}: mục ngoài manifest hoặc trùng.`);
      checkedScores(row);
      out.set(id, row);
    }
    if (out.size !== expected.size) throw new Error(`${label}: còn thiếu mục chấm.`);
    return out;
  }
  const ar = mapRatings(a.ratings, "Giáo viên 1"), br = mapRatings(b.ratings, "Giáo viên 2");
  const eligible = llmRows.filter((r) => r.judgeType === "llm" && expected.has(key(r)));
  if (eligible.some((r) => r.isCalibrationItem !== true || (r.rubricVersion && r.rubricVersion !== manifest.rubricVersion))) {
    throw new Error("Điểm LLM phải thuộc tập hiệu chuẩn và cùng phiên bản rubric.");
  }
  const llm = mapRatings(eligible, "LLM");
  const models = new Set(llmRows.filter((r) => expected.has(key(r))).map((r) => r.judgeId));
  if (models.size !== 1 || ![...models][0]?.startsWith("llm:")) throw new Error("Chỉ được dùng một phiên bản LLM.");
  const llmVsMean = itemKeys.map((id) => [llm.get(id)!.totalScore, (ar.get(id)!.totalScore + br.get(id)!.totalScore) / 2]);
  const humanPair = itemKeys.map((id) => [ar.get(id)!.totalScore, br.get(id)!.totalScore]);
  const llmIcc = icc21(llmVsMean), humanIcc = icc21(humanPair);
  return { n: itemKeys.length, llmIcc, humanIcc, minimum, threshold,
    status: itemKeys.length >= minimum && llmIcc >= threshold ? "MECHANICAL_PASS" : "BLOCKED",
    modelId: [...models][0], rubricVersion: manifest.rubricVersion,
    caveat: "ICC(2,1) công thức absolute agreement cho LLM so với trung bình hai giáo viên là chỉ báo vận hành. Hai phương pháp cố định không phải hai người chấm ngẫu nhiên; cần kiểm toán chấm độc lập, che điều kiện, manifest khóa trước và nguồn điểm thật. Không phải kết quả nghiên cứu hay phê duyệt." };
}
