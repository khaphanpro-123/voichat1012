/** Browser-safe proposal contract. Values are supplied by an authorized protocol
 * owner; this module supplies no approved design, timing or learned weights. */
export const STUDY_FEATURE_NAMES = ["bias", "cefr", "wordFreqLog", "userAvgAcc", "timesReviewedLog", "recentJudgeComposite"];
export type StudyAgeGroup = "g7_9" | "g11_12" | "g15_16" | "g18_19";
export type StudyArm = "hlr" | "dart";
export type StudyProtocolManifest = {
  protocolId: string; version: string; ageGroup: StudyAgeGroup; design: "matched-when-hlr-dart";
  allocation: { method: "external-sequence-attested"; sequenceRef: string };
  commonWhat: "least-completed-due"; commonHow: { taskCycle: number[]; humanRubricVersion?: string; humanOutcomeCriterionRef?: string };
  features: { policy: "omit-unmeasured-zero"; names: string[] };
  weights: { theta: number[]; alpha: number; provenanceRef: string; status: "candidate-unvalidated" | "externally-trained" };
  timing: { targetRecall: number; minIntervalHours: number; maxIntervalHours: number; firstIntervalHours: number };
  practice: { minimumCompletedPerItem: number };
  assessment: { immediateWindowHours: number; delayedAfterHours: number; delayedWindowHours: number; delayedAnchor: "practice-completed" };
  materials: { itemId: string; senseId: string; revision: number; contentHash: string }[];
  forms: { A: string; B: string; C: string };
};
const ref = (v: unknown) => typeof v === "string" && v.trim().length >= 3 && v.length <= 200 && !/[\r\n]/.test(v);
const positive = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
const hex = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function studyDate(value: unknown): Date {
  if (!(value instanceof Date) && (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(value))) throw new Error("Explicit timezone required");
  const date = new Date(value as string | Date);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid date");
  return date;
}
export function validateStudyProtocol(p: StudyProtocolManifest): void {
  if (!p || !ref(p.protocolId) || !ref(p.version) || !["g7_9", "g11_12", "g15_16", "g18_19"].includes(p.ageGroup) || p.design !== "matched-when-hlr-dart" ||
    p.allocation?.method !== "external-sequence-attested" || !ref(p.allocation.sequenceRef) || p.commonWhat !== "least-completed-due" ||
    !Array.isArray(p.commonHow?.taskCycle) || !p.commonHow.taskCycle.length || p.commonHow.taskCycle.length > 32 || p.commonHow.taskCycle.some(t => !Number.isInteger(t) || t < 0 || t > 3) ||
    (p.commonHow.taskCycle.some(t => t >= 2) && (!ref(p.commonHow.humanRubricVersion) || !ref(p.commonHow.humanOutcomeCriterionRef))) ||
    p.features?.policy !== "omit-unmeasured-zero" || JSON.stringify(p.features.names) !== JSON.stringify(STUDY_FEATURE_NAMES) ||
    !Array.isArray(p.weights?.theta) || p.weights.theta.length !== 6 || p.weights.theta.some(n => !Number.isFinite(n)) ||
    [1, 2, 5].some(i => p.weights.theta[i] !== 0) || !Number.isFinite(p.weights.alpha) || p.weights.alpha < 0 || p.weights.alpha > 5 ||
    !ref(p.weights.provenanceRef) || !["candidate-unvalidated", "externally-trained"].includes(p.weights.status) ||
    !p.timing || !positive(p.timing.targetRecall) || p.timing.targetRecall >= 1 || !positive(p.timing.minIntervalHours) ||
    !positive(p.timing.maxIntervalHours) || p.timing.maxIntervalHours < p.timing.minIntervalHours || !positive(p.timing.firstIntervalHours) ||
    p.timing.firstIntervalHours < p.timing.minIntervalHours || p.timing.firstIntervalHours > p.timing.maxIntervalHours ||
    !Number.isInteger(p.practice?.minimumCompletedPerItem) || p.practice.minimumCompletedPerItem < 1 ||
    !p.assessment || !positive(p.assessment.immediateWindowHours) || !positive(p.assessment.delayedAfterHours) || !positive(p.assessment.delayedWindowHours) ||
    p.assessment.delayedAfterHours <= p.assessment.immediateWindowHours || p.assessment.delayedAnchor !== "practice-completed" ||
    !Array.isArray(p.materials) || p.materials.length !== 6 || new Set(p.materials.map(m => m.itemId)).size !== 6 ||
    p.materials.some(m => !m.itemId.startsWith(`${p.ageGroup}-word-`) || !ref(m.senseId) || !Number.isInteger(m.revision) || m.revision < 1 || !hex(m.contentHash)) ||
    !p.forms || ![p.forms.A, p.forms.B, p.forms.C].every(hex)) throw new Error("Explicit complete matched-study protocol required");
}
export function commonTaskType(p: StudyProtocolManifest, completedCount: number): 0 | 1 | 2 | 3 {
  if (!Number.isInteger(completedCount) || completedCount < 0) throw new Error("Invalid completed count");
  return p.commonHow.taskCycle[completedCount % p.commonHow.taskCycle.length] as 0 | 1 | 2 | 3;
}
export function selectCommonStudyItem(candidates: { itemId: string; completed: number; due: boolean }[]): string | null {
  return [...candidates].filter(c => c.due).sort((a, b) => a.completed - b.completed || a.itemId.localeCompare(b.itemId))[0]?.itemId ?? null;
}
export function studyFeatureVector(completed: { recall: number }[]): number[] {
  return [1, 0, 0, completed.length ? completed.reduce((n, r) => n + r.recall, 0) / completed.length : .5,
    Math.log(1 + completed.length) / Math.log(50), 0];
}
export function studyTiming(p: StudyProtocolManifest, arm: StudyArm, features: number[], priorType: number | undefined) {
  const phi = [0, .33, .66, 1];
  const halfLife = Math.min(3650, Math.max(1 / 24, Math.pow(2, p.weights.theta.reduce((n, x, i) => n + x * features[i], 0)) * Math.exp((arm === "dart" && priorType !== undefined ? p.weights.alpha : 0) * phi[priorType ?? 0])));
  const hours = priorType === undefined ? p.timing.firstIntervalHours : Math.min(p.timing.maxIntervalHours, Math.max(p.timing.minIntervalHours, halfLife * Math.log2(1 / p.timing.targetRecall) * 24));
  return { halfLife, intervalDays: hours / 24, predictedRecall: Math.pow(2, -(hours / 24) / halfLife), lastRetrievalType: priorType };
}
export function practiceCoverage(p: StudyProtocolManifest, counts: Record<string, number>): boolean {
  return p.materials.every(m => (counts[m.itemId] ?? 0) >= p.practice.minimumCompletedPerItem);
}
export function studyStageWindow(p: StudyProtocolManifest, stage: "B" | "C", now: Date,
  allocation: { practiceClosesAt: string | Date; practiceCompletedAt?: string | Date },
  evidence: { baselineCompletedAt?: string | Date; immediateSubmittedAt?: string | Date }) {
  validateStudyProtocol(p);
  if (!evidence.baselineCompletedAt || !allocation.practiceCompletedAt) throw new Error("Actual baseline and practice completion required");
  const completed = studyDate(allocation.practiceCompletedAt);
  if (completed < studyDate(allocation.practiceClosesAt) || studyDate(evidence.baselineCompletedAt) >= completed) throw new Error("Invalid study chronology");
  const start = completed.getTime() + (stage === "C" ? p.assessment.delayedAfterHours * 3600000 : 0);
  const close = start + (stage === "B" ? p.assessment.immediateWindowHours : p.assessment.delayedWindowHours) * 3600000;
  if (!["B", "C"].includes(stage) || !Number.isFinite(now.getTime()) || now.getTime() < start || now.getTime() >= close) throw new Error("Outside protocol assessment window");
  return { opensAt: new Date(start), closesAt: new Date(close) };
}
