import { getAgeAssessment, hashAssessmentForm, publicAssessmentForm, scoreAssessment, type AssessmentAgeGroup, type AssessmentForm, type AssessmentStage, type AssessmentSubmission } from "@/lib/ageAssessments";

const groups: AssessmentAgeGroup[] = ["g7_9", "g11_12", "g15_16", "g18_19"];
const stages: AssessmentStage[] = ["A", "B", "C"];
function submission(form: AssessmentForm): AssessmentSubmission {
  return { formVersion: form.version, formHash: hashAssessmentForm(form), responses: form.items.map(item => ({ itemId: item.itemId, response: item.answerKey ?? item.acceptedResponses?.[0] ?? "Synthetic learner sentence for manual review." })) };
}

test.each(groups)("%s drafts preserve constructs/targets with alternate contexts, pending approval", group => {
  const forms = stages.map(stage => getAgeAssessment(group, stage));
  for (const form of forms) {
    expect(form.approvalStatus).toBe("pending");
    expect(form.validationStatus).toBe("authored_draft_not_validated");
    expect(form.items).toHaveLength(6);
    for (const construct of ["recognition", "cued_recall", "productive_use"]) expect(form.items.filter(item => item.construct === construct)).toHaveLength(2);
  }
  for (let i = 0; i < 6; i++) {
    expect(new Set(forms.map(form => form.items[i].targetId)).size).toBe(1);
    expect(new Set(forms.map(form => form.items[i].targetSense)).size).toBe(1);
    expect(new Set(forms.map(form => form.items[i].construct)).size).toBe(1);
    expect(new Set(forms.map(form => form.items[i].prompt)).size).toBe(3);
    expect(new Set(forms.map(form => form.items[i].contextId)).size).toBe(3);
  }
});

test("public projection removes keys, hidden target sense, rubric anchors and cued target words", () => {
  const form = getAgeAssessment("g7_9", "A");
  const shown = publicAssessmentForm(form);
  for (const item of shown.items) {
    expect(item).not.toHaveProperty("answerKey");
    expect(item).not.toHaveProperty("acceptedResponses");
    expect(item).not.toHaveProperty("targetSense");
    expect(item.rubric).not.toHaveProperty("anchors");
    if (item.construct === "cued_recall") expect(item.targetWord).toBe("");
  }
  expect(shown.formHash).toBe(hashAssessmentForm(form));
});

test("whole-form hash changes with prompts, support rules and private keys", () => {
  const form = getAgeAssessment("g15_16", "B");
  for (const change of [
    (f: AssessmentForm) => { f.items[0].prompt += " changed"; },
    (f: AssessmentForm) => { f.items[0].answerKey = "o99"; },
    (f: AssessmentForm) => { f.support.assistanceRule += " changed"; },
  ]) {
    const modified = structuredClone(form); change(modified);
    expect(hashAssessmentForm(modified)).not.toBe(hashAssessmentForm(form));
  }
});

test("scores closed tasks only and leaves productive results ungraded", () => {
  const form = getAgeAssessment("g18_19", "C");
  const result = scoreAssessment(form, submission(form));
  expect(result.subscales.recognition.points).toBe(2);
  expect(result.subscales.cued_recall.points).toBe(2);
  expect(result.subscales.productive_use).toEqual({ points: null, maxPoints: 16, pending: 2 });
  expect(result.total).toBeNull();
  expect(result.itemScores.filter(item => item.status === "manual_pending")).toHaveLength(2);
});

test("explicit unanswered retained as zeros, absent or duplicate items rejected", () => {
  const form = getAgeAssessment("g11_12", "A");
  const input = submission(form);
  input.responses = input.responses.map(item => ({ ...item, response: null }));
  expect(scoreAssessment(form, input).itemScores.every(item => item.status === "unanswered" && item.points === 0)).toBe(true);
  expect(() => scoreAssessment(form, { ...input, responses: input.responses.slice(1) })).toThrow(/All items/);
  expect(() => scoreAssessment(form, { ...input, responses: [input.responses[0], ...input.responses.slice(0, 5)] })).toThrow(/duplicate/);
});

test("rejects unknown fields, invalid option IDs, foreign items and version mismatch", () => {
  const form = getAgeAssessment("g7_9", "B");
  const original = submission(form);
  expect(() => scoreAssessment(form, { ...original, formVersion: "old" })).toThrow(/mismatch/);
  expect(() => scoreAssessment(form, { ...original, formHash: "stale" })).toThrow(/mismatch/);
  expect(() => scoreAssessment(form, { ...original, total: 99 } as AssessmentSubmission)).toThrow(/Unknown submission/);
  for (const row of [{ itemId: "foreign", response: "o1" }, { itemId: form.items[0].itemId, response: "o99" }, { itemId: form.items[0].itemId, response: "o1", points: 1 }]) {
    expect(() => scoreAssessment(form, { ...original, responses: [row, ...original.responses.slice(1)] })).toThrow();
  }
});

test("normalizes closed word response case/spacing without fuzzy or semantic grading", () => {
  const form = getAgeAssessment("g15_16", "A");
  const input = submission(form);
  input.responses[2].response = "  COMPARE  ";
  input.responses[3].response = "propose";
  const result = scoreAssessment(form, input);
  expect(result.itemScores[2].points).toBe(1);
  expect(result.itemScores[3].points).toBe(0);
  expect(() => scoreAssessment(form, { ...input, responses: [{ ...input.responses[0], response: "" }, ...input.responses.slice(1)] })).toThrow(/null/);
});

test("fresh generated forms cannot be altered by caller mutation of earlier form", () => {
  const form = getAgeAssessment("g7_9", "A");
  form.items[0].prompt = "mutated";
  expect(getAgeAssessment("g7_9", "A").items[0].prompt).not.toBe("mutated");
  expect(() => getAgeAssessment("unknown" as AssessmentAgeGroup, "A")).toThrow(/Unknown/);
});
