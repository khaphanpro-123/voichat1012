import { analyseCalibration, icc21, type Manifest, type TeacherFile, type LlmRow } from "@/lib/judgeCalibration";

function fixtures() {
  const values = [0, 2, 4, 6, 8];
  const items = values.map((_, i) => ({ testResultId: `synthetic-${i}`, itemId: `ct-${i}`, prompt: "synthetic", response: "synthetic" }));
  const rubric = (v: number) => ({ form: Math.min(v, 2), meaning: Math.min(Math.max(v - 2, 0), 2),
    use: Math.min(Math.max(v - 4, 0), 2), contextFit: Math.min(Math.max(v - 6, 0), 2) });
  const ratings = items.map((item, i) => ({ testResultId: item.testResultId, itemId: item.itemId, rubric: rubric(values[i]), totalScore: values[i] }));
  const manifest: Manifest = { rubricVersion: "ct-0-8-v1", frozenAt: "synthetic", items };
  const a: TeacherFile = { judgeId: "teacher-a", rubricVersion: manifest.rubricVersion, ratings };
  const b: TeacherFile = { judgeId: "teacher-b", rubricVersion: manifest.rubricVersion, ratings: structuredClone(ratings) };
  const llm: LlmRow[] = ratings.map((r) => ({ ...r, judgeType: "llm", judgeId: "llm:fixture", isCalibrationItem: true }));
  return { manifest, a, b, llm };
}

test("ICC matches the offline reference on perfect synthetic agreement", () => {
  const { manifest, a, b, llm } = fixtures();
  expect(icc21([[0, 0], [2, 2], [4, 4]])).toBeCloseTo(1);
  // Cross-checked against research/judge_icc.py on this non-perfect matrix.
  expect(icc21([[0, 1], [2, 1], [4, 5], [6, 5], [8, 7]])).toBeCloseTo(0.9411764705882351);
  const report = analyseCalibration(manifest, a, b, llm, 5);
  expect(report.status).toBe("MECHANICAL_PASS");
  expect(report.llmIcc).toBeCloseTo(1);
  expect(report.humanIcc).toBeCloseTo(1);
});

test("partial, duplicate and inconsistent scoring fail closed", () => {
  const { manifest, a, b, llm } = fixtures();
  expect(() => analyseCalibration(manifest, a, { ...b, ratings: b.ratings.slice(1) }, llm, 5)).toThrow(/thiếu/);
  expect(() => analyseCalibration(manifest, a, b, [...llm, llm[0]], 5)).toThrow(/trùng/);
  expect(() => analyseCalibration(manifest, { ...a, ratings: [{ ...a.ratings[0], totalScore: 8 }, ...a.ratings.slice(1)] }, b, llm, 5)).toThrow(/Tổng điểm/);
  expect(() => analyseCalibration(manifest, a, { ...b, judgeId: a.judgeId }, llm, 5)).toThrow(/khác nhau/);
});

test("small fixture remains blocked under the study threshold", () => {
  const { manifest, a, b, llm } = fixtures();
  expect(analyseCalibration(manifest, a, b, llm).status).toBe("BLOCKED");
});

test("non-calibration LLM score cannot satisfy the frozen manifest", () => {
  const { manifest, a, b, llm } = fixtures();
  expect(() => analyseCalibration(manifest, a, b, [{ ...llm[0], isCalibrationItem: false as true }, ...llm.slice(1)], 5)).toThrow(/tập hiệu chuẩn/);
});
