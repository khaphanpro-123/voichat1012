// lib/acis.ts
// ACIS — Adaptive Content Item Selector (quyết định WHAT).
//
// Đặc tả theo bản thảo "A Human–AI Adaptive Framework..." §3.4 (WHAT), §5.2:
//   - ACIS chỉ chọn trong tập D_u(t): mục từ-nghĩa đích ĐÃ được giáo viên duyệt
//     VÀ đến hạn theo quy tắc WHEN.
//   - Không tự tạo nghĩa mới, không viết lại học liệu, không chọn dạng nhiệm vụ
//     (đó là việc của RPTS/CARTS).
//   - Tập ứng viên rỗng → quy tắc fallback đã định trước ("wait"), KHÔNG tự
//     đưa mục ngoài chương trình vào bài học.
//   - Mọi quyết định phải kiểm toán được: lưu toàn bộ tập ứng viên, điểm từng
//     ứng viên và lý do chọn.
//
// Module này THUẦN HÀM (pure): không đọc/ghi DB. Caller chịu trách nhiệm
// snapshot trạng thái trước mốc quyết định và ghi DecisionLog.

export type AgeGroupId = "g7_9" | "g11_12" | "g15_16" | "g18_19";

export const AGE_GROUP_IDS: AgeGroupId[] = ["g7_9", "g11_12", "g15_16", "g18_19"];

/** Một đơn vị chọn: cặp (mục từ, nghĩa đích) đã duyệt. */
export interface ApprovedItemSense {
  itemId: string;              // vd "w_001" trong wordBank
  senseId: string;             // phân biệt nghĩa đích; bank 1 nghĩa → = itemId
  materialVersion: string;     // phiên bản học liệu đã duyệt
  programPriority: number;     // 0..1 — mức ưu tiên chương trình
  approved: boolean;           // bắt buộc true; ACIS không thấy mục chưa duyệt
}

/** Trạng thái học của cặp (người học, mục từ-nghĩa) tại mốc quyết định. */
export interface ItemLearningState {
  predictedRecall: number;     // p̂ ∈ [0,1] — từ DART/HLR, đóng băng trước t
  due: boolean;                // đủ điều kiện ôn theo quy tắc WHEN
  completedAttempts: number;   // chỉ lượt HOÀN TẤT; lượt bỏ dở không tính
  exposuresToday?: number;     // tổng lượt giao hôm nay (kể cả bỏ dở)
  isNew?: boolean;             // chưa có lịch sử — xử lý theo quy tắc định trước
}

export interface AcisCandidate extends ApprovedItemSense, ItemLearningState {}

/** Trọng số ưu tiên — ĐÓNG BĂNG trước khi chạy nghiên cứu (xem §5.2). */
export interface AcisWeights {
  wNeed: number;      // trọng số "nhu cầu ôn" = ρ_target − p̂
  wCoverage: number;  // trọng số độ phủ mục tiêu chương trình
  wPriority: number;  // trọng số programPriority của mục
  wRecency: number;   // phạt tiếp xúc gần đây (tránh lặp cùng mục trong ngày)
  rhoTarget: number;  // xác suất nhớ mục tiêu của nhóm (mặc định 0.9 như DART)
  maxExposuresPerDay: number; // trần tiếp xúc/ngày trước khi phạt tối đa
}

export const ACIS_POLICY_VERSION = "acis@1.0.0";

/**
 * Giá trị đề xuất v1 — CẦN giáo viên/người hướng dẫn ký duyệt trước khi
 * thu dữ liệu thật. Ghi trong DESIGN_FREEZE / preregistration.
 */
export const ACIS_WEIGHTS_V1: AcisWeights = {
  wNeed: 1.0,
  wCoverage: 0.5,
  wPriority: 0.25,
  wRecency: 0.4,
  rhoTarget: 0.9,
  maxExposuresPerDay: 3,
};

export interface CandidateScore {
  itemId: string;
  senseId: string;
  need: number;          // ρ_target − p̂ (cắt ≥ 0)
  coverage: number;      // phần mục tiêu chương trình chưa được bao phủ
  priority: number;      // programPriority nguyên bản
  recencyPenalty: number;// 0..1
  total: number;
}

export type AcisAction = "select" | "wait";

export interface AcisDecision {
  action: AcisAction;
  policyVersion: string;
  decisionAt: string;            // ISO — mốc ra quyết định
  weightsVersion: string;        // phiên bản trọng số ACIS_WEIGHTS
  selected?: {
    itemId: string;
    senseId: string;
    materialVersion: string;
    score: CandidateScore;
  };
  candidateScores: CandidateScore[]; // TOÀN BỘ tập ứng viên đủ điều kiện — audit
  excludedCount: number;              // ứng viên bị loại (chưa duyệt / chưa đến hạn)
  reason: string;
}

function clamp01(x: number): number {
  return Math.min(Math.max(x, 0), 1);
}

/** Điểm ưu tiên minh họa theo §3.4 — đặc tả ứng viên, chưa chứng minh tối ưu. */
export function scoreCandidate(
  c: AcisCandidate,
  weights: AcisWeights,
  uncoveredShare: number,
): CandidateScore {
  const need = Math.max(0, weights.rhoTarget - clamp01(c.predictedRecall));
  const coverage = clamp01(uncoveredShare);
  const priority = clamp01(c.programPriority);
  const exposures = c.exposuresToday ?? 0;
  const recencyPenalty = clamp01(exposures / weights.maxExposuresPerDay);
  const total =
    weights.wNeed * need +
    weights.wCoverage * coverage +
    weights.wPriority * priority -
    weights.wRecency * recencyPenalty;
  return {
    itemId: c.itemId,
    senseId: c.senseId,
    need,
    coverage,
    priority,
    recencyPenalty,
    total,
  };
}

/** fnv1a ổn định — tie-break tất định, không dùng Math.random (tái lập được). */
export function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface AcisInput {
  decisionAt: string;                 // ISO
  candidates: AcisCandidate[];        // trạng thái ĐÃ snapshot trước t
  weights?: AcisWeights;              // mặc định ACIS_WEIGHTS_V1
  weightsVersion?: string;            // mặc định "acis-weights@1.0.0"
  /**
   * coverageShare(i): phần mục tiêu chương trình CHƯA được bao phủ cho ứng
   * viên i, ∈ [0,1]. Caller tính từ nhật ký (vd tỉ lệ mục tiêu còn thiếu
   * lượt ôn). Hàm thuần — phải chỉ dùng dữ liệu trước t.
   */
  coverageShare: (c: AcisCandidate) => number;
}

/**
 * Hàm quyết định WHAT. Trả về AcisDecision có đủ trường audit.
 * Quy tắc rỗng: trả action="wait" — không bao giờ tự sinh mục mới.
 */
export function acisDecide(input: AcisInput): AcisDecision {
  const weights = input.weights ?? ACIS_WEIGHTS_V1;
  const weightsVersion = input.weightsVersion ?? "acis-weights@1.0.0";

  const eligible = input.candidates.filter(
    (c) => c.approved === true && c.due === true,
  );
  const excludedCount = input.candidates.length - eligible.length;

  if (eligible.length === 0) {
    return {
      action: "wait",
      policyVersion: ACIS_POLICY_VERSION,
      decisionAt: input.decisionAt,
      weightsVersion,
      candidateScores: [],
      excludedCount,
      reason:
        "Tập ứng viên rỗng: không có mục từ-nghĩa đích nào vừa được duyệt " +
        "vừa đến hạn ôn. Áp dụng quy tắc chờ đã định trước; ACIS không tự " +
        "đưa mục ngoài ngân hàng đã duyệt vào bài học.",
    };
  }

  const scored = eligible.map((c) => ({
    c,
    s: scoreCandidate(c, weights, input.coverageShare(c)),
  }));

  // Argmax; hòa điểm → stableHash(itemId::senseId) nhỏ nhất (tất định).
  scored.sort((a, b) => {
    if (b.s.total !== a.s.total) return b.s.total - a.s.total;
    return (
      stableHash(`${a.c.itemId}::${a.c.senseId}`) -
      stableHash(`${b.c.itemId}::${b.c.senseId}`)
    );
  });

  const winner = scored[0];
  return {
    action: "select",
    policyVersion: ACIS_POLICY_VERSION,
    decisionAt: input.decisionAt,
    weightsVersion,
    selected: {
      itemId: winner.c.itemId,
      senseId: winner.c.senseId,
      materialVersion: winner.c.materialVersion,
      score: winner.s,
    },
    candidateScores: scored.map((x) => x.s),
    excludedCount,
    reason:
      `Chọn ${winner.c.itemId}/${winner.c.senseId} trong ${eligible.length} ` +
      `ứng viên đủ điều kiện: need=${winner.s.need.toFixed(3)}, ` +
      `coverage=${winner.s.coverage.toFixed(3)}, ` +
      `priority=${winner.s.priority.toFixed(3)}, ` +
      `recencyPenalty=${winner.s.recencyPenalty.toFixed(3)}.`,
  };
}
