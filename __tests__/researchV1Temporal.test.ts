import { buildLaggedPredictionRows, type CompletedRetrieval } from "@/lib/researchV1Temporal";

const a: CompletedRetrieval = { participantId: "synthetic-p", itemId: "synthetic-w", eventId: "prior",
  issuedAt: 0, answeredAt: 1000, taskFormat: "recognition", outcomeCorrect: true };
const b: CompletedRetrieval = { ...a, eventId: "outcome", issuedAt: 86401000,
  answeredAt: 86402000, taskFormat: "sentence", outcomeCorrect: false };

describe("lagged research prediction contract (synthetic)", () => {
  it("uses prior completed task format and next outcome, independent of input order", () => {
    expect(buildLaggedPredictionRows([b, a])).toEqual([{
      participantId: "synthetic-p", itemId: "synthetic-w", priorEventId: "prior",
      outcomeEventId: "outcome", previousCompletedTaskFormat: "recognition",
      elapsedDays: 1, nextOutcomeCorrect: false,
    }]);
  });
  it("rejects overlapping, duplicate, or incomplete events", () => {
    expect(() => buildLaggedPredictionRows([a, { ...b, issuedAt: 1000 }])).toThrow();
    expect(() => buildLaggedPredictionRows([a, { ...b, eventId: "prior" }])).toThrow();
    expect(() => buildLaggedPredictionRows([{ ...a, taskFormat: "" }])).toThrow();
  });
  it("never joins different learners or items", () => {
    expect(buildLaggedPredictionRows([a, { ...b, participantId: "other" }])).toEqual([]);
    expect(buildLaggedPredictionRows([a, { ...b, itemId: "other" }])).toEqual([]);
  });
});
