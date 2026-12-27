import { validateStudyProtocol, STUDY_FEATURE_NAMES, studyFeatureVector, studyTiming, commonTaskType, selectCommonStudyItem, studyStageWindow, practiceCoverage, type StudyProtocolManifest } from "@/lib/studyProtocol";
import { hashStudyProtocol } from "@/lib/studyProtocolHash";
function protocol(): StudyProtocolManifest { return {
  protocolId: "synthetic-protocol", version: "synthetic-v1", ageGroup: "g7_9", design: "matched-when-hlr-dart",
  allocation: { method: "external-sequence-attested", sequenceRef: "synthetic-sequence" }, commonWhat: "least-completed-due", commonHow: { taskCycle: [0, 1] },
  features: { policy: "omit-unmeasured-zero", names: [...STUDY_FEATURE_NAMES] }, weights: { theta: [1, 0, 0, .2, .1, 0], alpha: .5, provenanceRef: "synthetic-only-not-fitted", status: "candidate-unvalidated" },
  timing: { targetRecall: .8, minIntervalHours: 1, maxIntervalHours: 48, firstIntervalHours: 1 }, practice: { minimumCompletedPerItem: 1 },
  assessment: { immediateWindowHours: 24, delayedAfterHours: 72, delayedWindowHours: 24, delayedAnchor: "practice-completed" },
  materials: Array.from({ length: 6 }, (_, i) => ({ itemId: `g7_9-word-${i + 1}`, senseId: `synthetic-sense-${i}`, revision: 1, contentHash: "a".repeat(64) })), forms: { A: "a".repeat(64), B: "b".repeat(64), C: "c".repeat(64) },
}; }
test("no protocol, weight provenance or timeline defaults are invented", () => {
  expect(() => validateStudyProtocol(protocol())).not.toThrow();
  for (const mutate of [(p: any) => { delete p.weights.provenanceRef; }, (p: any) => { delete p.timing.firstIntervalHours; }, (p: any) => { delete p.allocation.sequenceRef; }, (p: any) => { p.weights.theta[1] = .4; }, (p: any) => { p.assessment.delayedAfterHours = 12; }]) {
    const p = protocol(); mutate(p); expect(() => validateStudyProtocol(p)).toThrow();
  }
});
test("both arms share WHAT and HOW; only WHEN may use different alpha", () => {
  const p = protocol(), candidates = [{ itemId: "z", completed: 1, due: true }, { itemId: "b", completed: 0, due: true }, { itemId: "a", completed: 0, due: true }];
  expect(selectCommonStudyItem(candidates)).toBe("a");
  expect(selectCommonStudyItem(candidates.map(c => ({ ...c, due: false })))).toBeNull();
  expect(commonTaskType(p, 1)).toBe(1); expect(commonTaskType(p, 2)).toBe(0);
  const features = studyFeatureVector([{ recall: 1 }, { recall: 0 }]);
  expect([features[1], features[2], features[5]]).toEqual([0, 0, 0]);
  expect(studyTiming(p, "dart", features, 1).halfLife).toBeGreaterThan(studyTiming(p, "hlr", features, 1).halfLife);
  const nested = { ...p, weights: { ...p.weights, alpha: 0 } };
  expect(studyTiming(nested, "dart", features, 1)).toEqual(studyTiming(nested, "hlr", features, 1));
});
test("productive cycles require frozen human rubric and outcome criterion provenance", () => {
  const p = protocol(); p.commonHow.taskCycle = [2]; expect(() => validateStudyProtocol(p)).toThrow();
  p.commonHow.humanRubricVersion = "synthetic-human-rubric"; p.commonHow.humanOutcomeCriterionRef = "synthetic-binary-criterion";
  expect(() => validateStudyProtocol(p)).not.toThrow();
});
test("frozen hash covers weights, selected materials and stage chronology", () => {
  const p = protocol(), hash = hashStudyProtocol(p);
  const changed = structuredClone(p); changed.practice.minimumCompletedPerItem = 2;
  expect(hashStudyProtocol(changed)).not.toBe(hash);
  expect(practiceCoverage(p, Object.fromEntries(p.materials.map(m => [m.itemId, 1])))).toBe(true);
  expect(practiceCoverage(p, {})).toBe(false);
});
test("B requires actual post-practice milestone; C allows missing B and uses server clock", () => {
  const p = protocol(), baseline = { baselineCompletedAt: "2026-01-01T00:00:00Z" };
  expect(() => studyStageWindow(p, "B", new Date("2026-01-03T00:00:00Z"), { practiceClosesAt: "2026-01-02T00:00:00Z" }, baseline)).toThrow();
  const a = { practiceClosesAt: "2026-01-02T00:00:00Z", practiceCompletedAt: "2026-01-03T00:00:00Z" };
  expect(() => studyStageWindow(p, "B", new Date("2026-01-04T00:00:00Z"), a, baseline)).toThrow();
  expect(() => studyStageWindow(p, "C", new Date("2026-01-05T23:59:59Z"), a, baseline)).toThrow();
  expect(studyStageWindow(p, "C", new Date("2026-01-06T00:00:00Z"), a, baseline).opensAt).toEqual(new Date("2026-01-06T00:00:00Z"));
});
