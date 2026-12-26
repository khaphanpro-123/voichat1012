import { assessmentWindow, validateAssessmentPlan, type AssessmentPlan } from "@/lib/assessmentPolicy";
import type { AssessmentStage } from "@/lib/ageAssessments";

function plan(): AssessmentPlan {
  return { ageGroup: "g7_9", approvedBy: "synthetic-teacher", approvedAt: "2026-01-01T00:00:00Z",
    baselineClosesAt: "2026-01-03T00:00:00Z", trainingCompletedAt: "2026-01-10T00:00:00Z",
    immediateWindowHours: 24, delayedAfterHours: 72, delayedWindowHours: 24,
    milestoneSource: "synthetic-explicit-training-completion", revision: 1 };
}
const at = (time: string) => new Date(time);

test.each(["immediateWindowHours", "delayedAfterHours", "delayedWindowHours", "baselineClosesAt", "approvedAt", "milestoneSource"] as const)("no implicit default for %s", key => {
  const p = plan(); delete (p as unknown as Record<string, unknown>)[key];
  expect(() => validateAssessmentPlan(p)).toThrow();
});

test("baseline is available before its explicit closing time and closed exactly at it", () => {
  expect(assessmentWindow(plan(), "A", at("2026-01-02T00:00:00Z"), [])).toEqual({ opensAt: at("2026-01-01T00:00:00Z"), closesAt: at("2026-01-03T00:00:00Z") });
  expect(() => assessmentWindow(plan(), "A", at("2026-01-03T00:00:00Z"), [])).toThrow(/closed/);
});

test("baseline cannot open before approval time", () => {
  expect(() => assessmentWindow(plan(), "A", at("2025-12-31T23:59:59Z"), [])).toThrow();
});

test("posttests need a recorded completion milestone, without an inferred date", () => {
  const p = plan(); delete p.trainingCompletedAt;
  expect(() => assessmentWindow(p, "B", at("2026-01-10T01:00:00Z"), ["A"])).toThrow(/milestone/);
  expect(() => assessmentWindow(p, "C", at("2026-01-13T01:00:00Z"), ["A"])).toThrow(/milestone/);
});

test.each(["B", "C"] as AssessmentStage[])("%s requires baseline", stage => {
  expect(() => assessmentWindow(plan(), stage, at("2026-01-13T00:00:00Z"), [])).toThrow(/Baseline/);
});

test.each(["A", "B", "C"] as AssessmentStage[])("completed %s cannot be issued/submitted again", stage => {
  expect(() => assessmentWindow(plan(), stage, at("2026-01-02T00:00:00Z"), ["A", "B", "C"])).toThrow(/already/);
});

test("immediate window uses supplied server clock and includes open/excludes close", () => {
  const p = plan();
  expect(() => assessmentWindow(p, "B", at("2026-01-09T23:59:59Z"), ["A"])).toThrow(/outside/);
  expect(assessmentWindow(p, "B", at("2026-01-10T00:00:00Z"), ["A"]).opensAt).toEqual(at("2026-01-10T00:00:00Z"));
  expect(() => assessmentWindow(p, "B", at("2026-01-11T00:00:00Z"), ["A"])).toThrow(/outside/);
});

test("delayed window is anchored to training, even when B is missing", () => {
  const p = plan();
  expect(() => assessmentWindow(p, "C", at("2026-01-12T23:59:59Z"), ["A"])).toThrow(/outside/);
  expect(assessmentWindow(p, "C", at("2026-01-13T00:00:00Z"), ["A"])).toEqual({ opensAt: at("2026-01-13T00:00:00Z"), closesAt: at("2026-01-14T00:00:00Z") });
  expect(() => assessmentWindow(p, "C", at("2026-01-14T00:00:00Z"), ["A"])).toThrow(/outside/);
});

test("overlapping posttest windows and invalid milestone chronology rejected", () => {
  for (const delayedAfterHours of [0, -1, 12, 24, NaN, Infinity]) expect(() => validateAssessmentPlan({ ...plan(), delayedAfterHours })).toThrow();
  expect(() => validateAssessmentPlan({ ...plan(), trainingCompletedAt: "2026-01-02T00:00:00Z" })).toThrow();
  expect(() => validateAssessmentPlan({ ...plan(), approvedAt: "2026-01-04T00:00:00Z" })).toThrow();
});

test("invalid server clock and unknown stage fail closed", () => {
  expect(() => assessmentWindow(plan(), "B", new Date("invalid"), ["A"])).toThrow();
  expect(() => assessmentWindow(plan(), "unexpected" as AssessmentStage, at("2026-01-13T01:00:00Z"), ["A"])).toThrow();
});
