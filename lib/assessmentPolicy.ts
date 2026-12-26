import type { AssessmentStage } from "./ageAssessments";

export type AssessmentPlan = { ageGroup: string; baselineClosesAt: Date | string;
  trainingCompletedAt?: Date | string | null; immediateWindowHours: number;
  delayedAfterHours: number; delayedWindowHours: number; approvedBy: string; approvedAt: Date | string;
  milestoneSource: string; revision: number };
export function validateAssessmentPlan(p: AssessmentPlan) {
  const validDate = (d: unknown) => typeof d === "string" || d instanceof Date ? Number.isFinite(new Date(d).getTime()) : false;
  if (!p || !["g7_9", "g11_12", "g15_16", "g18_19"].includes(p.ageGroup) || !p.approvedBy || !p.milestoneSource ||
      !validDate(p.baselineClosesAt) || !validDate(p.approvedAt) || new Date(p.approvedAt) >= new Date(p.baselineClosesAt) || !Number.isInteger(p.revision) || p.revision < 1 ||
      [p.immediateWindowHours, p.delayedAfterHours, p.delayedWindowHours].some(x => !Number.isFinite(x) || x <= 0) ||
      p.delayedAfterHours <= p.immediateWindowHours || (p.trainingCompletedAt && (!validDate(p.trainingCompletedAt) || new Date(p.trainingCompletedAt) <= new Date(p.baselineClosesAt)))) {
    throw new Error("Invalid approved assessment plan");
  }
}
export function assessmentWindow(plan: AssessmentPlan, stage: AssessmentStage, now: Date, completed: AssessmentStage[]) {
  validateAssessmentPlan(plan);
  if (!["A", "B", "C"].includes(stage) || !Number.isFinite(now.getTime()) || now < new Date(plan.approvedAt)) throw new Error("Invalid decision time/stage");
  if (completed.includes(stage)) throw new Error("Assessment already submitted");
  if (stage === "A") {
    if (now >= new Date(plan.baselineClosesAt)) throw new Error("Baseline window closed");
    return { opensAt: new Date(plan.approvedAt), closesAt: new Date(plan.baselineClosesAt) };
  }
  if (!completed.includes("A")) throw new Error("Baseline required");
  if (!plan.trainingCompletedAt) throw new Error("Training completion milestone required");
  const anchor = new Date(plan.trainingCompletedAt).getTime();
  const start = stage === "B" ? anchor : anchor + plan.delayedAfterHours * 3600000;
  const end = start + (stage === "B" ? plan.immediateWindowHours : plan.delayedWindowHours) * 3600000;
  if (now.getTime() < start || now.getTime() >= end) throw new Error("Assessment outside approved window");
  // Missing immediate testing remains missing; it must not erase a delayed outcome.
  return { opensAt: new Date(start), closesAt: new Date(end) };
}
