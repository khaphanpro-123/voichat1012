import {
  rptsDecide,
  AGE_GROUP_POLICIES_PROPOSAL,
  RPTS_POLICY_VERSION,
  RptsLearnerItemState,
} from "../lib/rpts";

const T0 = "2026-12-26T00:00:00.000Z";

function state(over: Partial<RptsLearnerItemState> = {}): RptsLearnerItemState {
  return {
    predictedRecall: 0.5,
    completedReceptive: 0,
    consecutiveProductive: 0,
    ...over,
  };
}

describe("RPTS — HOW policy (bản thảo §3.4, §5.3)", () => {
  test("mục mới (chưa có lượt R) → luôn R, P bị loại vì thiếu nền tiếp nhận", () => {
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g15_16",
      state: state({ predictedRecall: 0.9, completedReceptive: 0 }),
    });
    expect(d.target).toBe("R");
    expect(d.validTargets).toEqual(["R"]);
    expect(d.reasons.P).toMatch(/completedReceptive/);
  });

  test("p̂ thấp → P bị loại dù đủ lượt R", () => {
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g18_19",
      state: state({ predictedRecall: 0.3, completedReceptive: 5 }),
    });
    expect(d.target).toBe("R");
    expect(d.reasons.P).toMatch(/p̂/);
  });

  test("đủ điều kiện + p̂ cao (pha củng cố) → P", () => {
    const pol = AGE_GROUP_POLICIES_PROPOSAL.g18_19;
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g18_19",
      state: state({
        predictedRecall: pol.rhoConsolidation + 0.05,
        completedReceptive: pol.minCompletedReceptive,
        consecutiveProductive: 0,
      }),
    });
    expect(d.target).toBe("P");
    expect(d.validTargets).toEqual(["R", "P"]);
  });

  test("đủ điều kiện P nhưng p̂ ở vùng giữa → R (P chỉ ưu tiên khi củng cố)", () => {
    const pol = AGE_GROUP_POLICIES_PROPOSAL.g18_19;
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g18_19",
      state: state({
        predictedRecall: pol.minPredictedRecallForProductive + 0.01, // ≥ min nhưng < rhoConsolidation
        completedReceptive: pol.minCompletedReceptive,
        consecutiveProductive: 0,
      }),
    });
    expect(d.validTargets).toEqual(["R", "P"]);
    expect(d.target).toBe("R");
  });

  test("trần P liên tiếp: đạt maxConsecutiveProductive → P bị loại", () => {
    const pol = AGE_GROUP_POLICIES_PROPOSAL.g7_9;
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g7_9",
      state: state({
        predictedRecall: 0.95,
        completedReceptive: 5,
        consecutiveProductive: pol.maxConsecutiveProductive,
      }),
    });
    expect(d.target).toBe("R");
    expect(d.reasons.P).toMatch(/consecutiveProductive/);
  });

  test("giáo viên khóa P cho mục → P bị loại kể cả khi đủ điều kiện", () => {
    const pol = AGE_GROUP_POLICIES_PROPOSAL.g18_19;
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g18_19",
      state: state({
        predictedRecall: 0.95,
        completedReceptive: 5,
        consecutiveProductive: 0,
      }),
      productiveApprovedForItem: false,
    });
    expect(d.target).toBe("R");
    expect(d.reasons.P).toMatch(/khóa P/);
  });

  test("ngưỡng theo nhóm tuổi: g7_9 khó đạt P hơn g18_19", () => {
    // cùng state, g7_9 yêu cầu nhiều lượt R hơn
    const s = state({ predictedRecall: 0.8, completedReceptive: 2, consecutiveProductive: 0 });
    const young = rptsDecide({ decisionAt: T0, ageGroup: "g7_9", state: s });
    const adult = rptsDecide({ decisionAt: T0, ageGroup: "g18_19", state: s });
    expect(young.validTargets).not.toContain("P");
    expect(adult.validTargets).toContain("P");
  });

  test("cấu hình lỗi (không target nào hợp lệ) → fallback R kèm cảnh báo", () => {
    const d = rptsDecide({
      decisionAt: T0,
      ageGroup: "g15_16",
      state: state({ predictedRecall: 0.9, completedReceptive: 5 }),
      policy: {
        ageGroup: "g15_16",
        allowedTargets: [], // lỗi cấu hình
        minCompletedReceptive: 0,
        minPredictedRecallForProductive: 0,
        maxConsecutiveProductive: 99,
        rhoConsolidation: 0.5,
      },
    });
    expect(d.target).toBe("R");
    expect(d.reason).toMatch(/CẢNH BÁO/);
  });

  test("quyết định tất định + đóng dấu phiên bản", () => {
    const input = {
      decisionAt: T0,
      ageGroup: "g11_12" as const,
      state: state({ predictedRecall: 0.9, completedReceptive: 3 }),
    };
    const d1 = rptsDecide(input);
    const d2 = rptsDecide(input);
    expect(d1).toEqual(d2);
    expect(d1.policyVersion).toBe(RPTS_POLICY_VERSION);
    expect(d1.decisionAt).toBe(T0);
    expect(d1.ageGroup).toBe("g11_12");
  });
});
