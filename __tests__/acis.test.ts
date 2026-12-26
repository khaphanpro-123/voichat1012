import {
  acisDecide,
  scoreCandidate,
  stableHash,
  ACIS_WEIGHTS_V1,
  AcisCandidate,
} from "../lib/acis";

const T0 = "2026-12-26T00:00:00.000Z";

function cand(over: Partial<AcisCandidate> = {}): AcisCandidate {
  return {
    itemId: "w_001",
    senseId: "w_001",
    materialVersion: "wordbank@frozen",
    programPriority: 0.5,
    approved: true,
    predictedRecall: 0.5,
    due: true,
    completedAttempts: 2,
    exposuresToday: 0,
    ...over,
  };
}

const noCoverage = () => 0;

describe("ACIS — WHAT policy (bản thảo §3.4, §5.2)", () => {
  test("chọn ứng viên có need cao nhất khi các yếu tố khác bằng nhau", () => {
    const d = acisDecide({
      decisionAt: T0,
      coverageShare: noCoverage,
      candidates: [
        cand({ itemId: "w_a", predictedRecall: 0.9 }), // need ~0
        cand({ itemId: "w_b", predictedRecall: 0.2 }), // need lớn
        cand({ itemId: "w_c", predictedRecall: 0.5 }),
      ],
    });
    expect(d.action).toBe("select");
    expect(d.selected?.itemId).toBe("w_b");
  });

  test("tập ứng viên rỗng → wait, KHÔNG tự sinh mục mới", () => {
    const d = acisDecide({
      decisionAt: T0,
      coverageShare: noCoverage,
      candidates: [
        cand({ due: false }),
        cand({ itemId: "w_x", approved: false }), // chưa duyệt → loại
      ],
    });
    expect(d.action).toBe("wait");
    expect(d.selected).toBeUndefined();
    expect(d.excludedCount).toBe(2);
    expect(d.candidateScores).toHaveLength(0);
  });

  test("mục chưa duyệt hoặc chưa đến hạn bị loại khỏi candidateScores", () => {
    const d = acisDecide({
      decisionAt: T0,
      coverageShare: noCoverage,
      candidates: [
        cand({ itemId: "w_ok" }),
        cand({ itemId: "w_pending", approved: false }),
        cand({ itemId: "w_notdue", due: false }),
      ],
    });
    expect(d.action).toBe("select");
    expect(d.selected?.itemId).toBe("w_ok");
    expect(d.candidateScores.map((s) => s.itemId)).toEqual(["w_ok"]);
    expect(d.excludedCount).toBe(2);
  });

  test("recency penalty: cùng need, mục ít bị giao hôm nay thắng", () => {
    const d = acisDecide({
      decisionAt: T0,
      coverageShare: noCoverage,
      candidates: [
        cand({ itemId: "w_fresh", predictedRecall: 0.3, exposuresToday: 0 }),
        cand({ itemId: "w_tired", predictedRecall: 0.3, exposuresToday: 3 }),
      ],
    });
    expect(d.selected?.itemId).toBe("w_fresh");
  });

  test("tie-break tất định: cùng điểm → hash(itemId) nhỏ nhất thắng, chạy 2 lần giống nhau", () => {
    const mk = () =>
      acisDecide({
        decisionAt: T0,
        coverageShare: noCoverage,
        candidates: [
          cand({ itemId: "w_b", senseId: "w_b", predictedRecall: 0.5, programPriority: 0.5 }),
          cand({ itemId: "w_a", senseId: "w_a", predictedRecall: 0.5, programPriority: 0.5 }),
        ],
      });
    const d1 = mk();
    const d2 = mk();
    expect(d1.selected?.itemId).toBe(d2.selected?.itemId);
    // xác định ai thắng theo hash của "itemId::senseId"
    const winner =
      stableHash("w_a::w_a") < stableHash("w_b::w_b") ? "w_a" : "w_b";
    expect(d1.selected?.itemId).toBe(winner);
  });

  test("programPriority và coverage đóng góp vào total score", () => {
    const s1 = scoreCandidate(cand({ programPriority: 1 }), ACIS_WEIGHTS_V1, 0);
    const s2 = scoreCandidate(cand({ programPriority: 0 }), ACIS_WEIGHTS_V1, 0);
    expect(s1.total).toBeGreaterThan(s2.total);
    const s3 = scoreCandidate(cand(), ACIS_WEIGHTS_V1, 1);
    const s4 = scoreCandidate(cand(), ACIS_WEIGHTS_V1, 0);
    expect(s3.total).toBeGreaterThan(s4.total);
  });

  test("audit: candidateScores chứa điểm thành phần của MỌI ứng viên đủ điều kiện", () => {
    const d = acisDecide({
      decisionAt: T0,
      coverageShare: noCoverage,
      candidates: [cand({ itemId: "w_1" }), cand({ itemId: "w_2" }), cand({ itemId: "w_3" })],
    });
    expect(d.candidateScores).toHaveLength(3);
    for (const s of d.candidateScores) {
      expect(s).toHaveProperty("need");
      expect(s).toHaveProperty("coverage");
      expect(s).toHaveProperty("priority");
      expect(s).toHaveProperty("recencyPenalty");
      expect(s).toHaveProperty("total");
    }
    // sắp xếp giảm dần theo total
    for (let i = 1; i < d.candidateScores.length; i++) {
      expect(d.candidateScores[i - 1].total).toBeGreaterThanOrEqual(d.candidateScores[i].total);
    }
  });

  test("policyVersion + decisionAt + weightsVersion được đóng dấu vào quyết định", () => {
    const d = acisDecide({ decisionAt: T0, coverageShare: noCoverage, candidates: [cand()] });
    expect(d.policyVersion).toBe("acis@1.0.0");
    expect(d.decisionAt).toBe(T0);
    expect(d.weightsVersion).toBe("acis-weights@1.0.0");
  });
});
