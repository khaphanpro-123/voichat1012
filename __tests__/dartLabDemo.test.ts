import { DART_LAB_PROFILES, RETRIEVAL_LABELS, runDartLabDecision } from "@/lib/dartLabDemo";
import { predictRecall } from "@/lib/dart";

describe("DART/CARTS Lab synthetic decision engine", () => {
  it.each(DART_LAB_PROFILES)("runs WHEN-WHAT-HOW for $id without external services", (profile) => {
    const result = runDartLabDecision(profile, 0.9);
    expect(result.evidenceLevel).toBe("synthetic-demo-only");
    expect(result.policy).toContain("CARTS-Lite");
    expect(result.when.intervalDays).toBeGreaterThanOrEqual(1);
    expect(result.when.halfLifeDays).toBeGreaterThan(0);
    expect(result.when.targetRecall).toBeCloseTo(0.9, 8);
    expect(result.when.predictedRecall).toBeCloseTo(
      predictRecall(result.when.halfLifeDays, result.when.intervalDays),
      8,
    );
    expect(profile.contexts.map((item) => item.id)).toContain(result.what.contextId);
    expect(result.what.context).toBeTruthy();
    expect(RETRIEVAL_LABELS).toContain(result.how.taskLabel);
    expect(result.how.medium).toBe("text");
  });

  it("clamps target recall to the documented sandbox range", () => {
    expect(runDartLabDecision(DART_LAB_PROFILES[0], 0.1).when.targetRecall).toBe(0.75);
    expect(runDartLabDecision(DART_LAB_PROFILES[0], 1).when.targetRecall).toBe(0.95);
  });

  it("selects a context beyond the already-seen synthetic context", () => {
    const profile = DART_LAB_PROFILES[1];
    const result = runDartLabDecision(profile);
    expect(profile.seenContextIds).not.toContain(result.what.contextId);
    expect(result.what.diversityScore).toBeGreaterThan(0);
  });
});
