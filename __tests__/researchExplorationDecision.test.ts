import { decideTaskType, DART_EXPLORATION_EPSILON, RETRIEVAL_POLICY_VERSION } from "@/lib/retrievalTasks/session";

const item = { word: "contribute", vocabularyId: "w_001", cefrOfWord: "B1" as const, timesReviewed: 4, userAvgAccuracy: 0.9 };

describe("DART retrieval exploration decision records", () => {
  it("records a reproducible epsilon-selected branch without relying on client input", () => {
    const values = [0.10, 0.74];
    const decision = decideTaskType(item, { participantCefr: "B1", scheduler: "dart", epsilonExplore: true, rand: () => values.shift()! });
    expect(decision).toEqual({
      retrievalType: 2,
      heuristicRetrievalType: 3,
      epsilon: DART_EXPLORATION_EPSILON,
      epsilonDraw: 0.10,
      explorationSelected: true,
      explorationEligibleTypes: [0, 1, 2, 3],
      explorationSelectionDraw: 0.74,
    });
    expect(RETRIEVAL_POLICY_VERSION).toBe("retrieval-policy-v1");
  });

  it("records a non-exploration DART branch and leaves other arms at epsilon zero", () => {
    const dart = decideTaskType(item, { participantCefr: "B1", scheduler: "dart", epsilonExplore: true, rand: () => 0.8 });
    expect(dart).toMatchObject({ retrievalType: 3, heuristicRetrievalType: 3, epsilon: 0.20, epsilonDraw: 0.8, explorationSelected: false });
    const hlr = decideTaskType(item, { participantCefr: "B1", scheduler: "hlr", epsilonExplore: false });
    expect(hlr).toEqual({ retrievalType: 3, heuristicRetrievalType: 3, epsilon: 0, explorationSelected: false });
  });

  it("rejects invalid injected random values instead of silently changing the allocation policy", () => {
    expect(() => decideTaskType(item, { participantCefr: "B1", scheduler: "dart", epsilonExplore: true, rand: () => 1 })).toThrow("[0, 1)");
  });
});

describe("RPTS allowedTypes constraint (HOW target R/P)", () => {
  // Same high-accuracy item: unconstrained heuristic picks d=3 (paraphrase).
  it("clamps the heuristic into the receptive pool {0,1} for target R", () => {
    const d = decideTaskType(item, {
      participantCefr: "B1", scheduler: "hlr",
      allowedTypes: [0, 1],
    });
    expect(d.retrievalType).toBe(1); // nearest allowed to 3 → 1
    expect(d.heuristicRetrievalType).toBe(1);
  });

  it("clamps a low-accuracy item up into the productive pool {2,3} for target P", () => {
    const weak = { ...item, timesReviewed: 0, userAvgAccuracy: 0.4 }; // heuristic → 0
    const d = decideTaskType(weak, {
      participantCefr: "B1", scheduler: "hlr",
      allowedTypes: [2, 3],
    });
    expect(d.retrievalType).toBe(2); // nearest allowed to 0 → 2
  });

  it("restricts epsilon exploration draws to the allowed pool", () => {
    const values = [0.10, 0.99]; // force exploration branch, pick last eligible
    const d = decideTaskType(item, {
      participantCefr: "B1", scheduler: "dart", epsilonExplore: true,
      allowedTypes: [0, 1],
      rand: () => values.shift()!,
    });
    expect(d.explorationSelected).toBe(true);
    expect(d.explorationEligibleTypes).toEqual([0, 1]);
    expect([0, 1]).toContain(d.retrievalType);
  });

  it("empty allowedTypes falls back to default CEFR eligibility", () => {
    const d = decideTaskType(item, {
      participantCefr: "A2", scheduler: "hlr", allowedTypes: [],
    });
    // A2 eligible pool is [0,1,2]; heuristic 3 clamps to 2.
    expect(d.retrievalType).toBe(2);
  });
});

