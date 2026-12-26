// lib/rpts.ts
// RPTS — Receptive-Productive Task Selector (quyết định HOW ở cấp MỤC TIÊU).
//
// Đặc tả theo bản thảo §3.4 (HOW), §5.3:
//   - RPTS chỉ chọn mục tiêu "R" (tiếp nhận) hoặc "P" (sản sinh) cho mục đã
//     được ACIS chọn. Nó KHÔNG chọn dạng truy hồi cụ thể (MCQ/Cloze/...),
//     không chọn kênh chữ/âm thanh, không chọn mức đa dạng ngữ cảnh — đó là
//     câu hỏi của CARTS ở giai đoạn sau.
//   - Tập hợp lệ Q^ok_{g,i} ⊆ {R,P} phụ thuộc NHÓM TUỔI g và mục i, do giáo
//     viên duyệt. Không mặc định P luôn khó hơn R.
//   - Mọi ràng buộc tần suất, ngưỡng chuyển tiếp và trường hợp chỉ còn một
//     mục tiêu hợp lệ phải được định trước và ghi phiên bản.
//
// Module THUẦN HÀM. Caller snapshot trạng thái trước t và ghi DecisionLog.

import { AgeGroupId } from "./acis";

export type TaskTarget = "R" | "P";

export const RPTS_POLICY_VERSION = "rpts@0.1.0-proposal";

/**
 * Chính sách phân bổ theo nhóm tuổi — ĐỀ XUẤT v0.1, CHƯA được giáo viên
 * duyệt. Con số cụ thể (ngưỡng, trần tần suất) phải được chốt trong
 * DESIGN_FREEZE/preregistration trước khi thu dữ liệu.
 *
 * Quy tắc cốt lõi (giống nhau mọi nhóm, chỉ khác tham số):
 *   P chỉ hợp lệ khi MỌI điều kiện sau đúng:
 *     1. "P" ∈ allowedTargets của nhóm tuổi;
 *     2. số lượt tiếp nhận HOÀN TẤT của mục này ≥ minCompletedReceptive;
 *     3. predictedRecall hiện tại ≥ minPredictedRecallForProductive;
 *     4. số lượt P liên tiếp gần nhất < maxConsecutiveProductive.
 *   Nếu chỉ R hợp lệ → R. Nếu cả hai hợp lệ → chọn P khi mục đang ở pha
 *   "củng cố" (p̂ ≥ rhoConsolidation), ngược lại R — tức sản sinh được ưu
 *   tiên cho mục đã vững, tiếp nhận cho mục đang học.
 */
export interface AgeGroupPolicy {
  ageGroup: AgeGroupId;
  /** Q^ok — tập mục tiêu được duyệt cho nhóm tuổi này. */
  allowedTargets: TaskTarget[];
  minCompletedReceptive: number;
  minPredictedRecallForProductive: number;
  maxConsecutiveProductive: number;
  /** p̂ tối thiểu để mục được coi là "củng cố" → ưu tiên P khi cả hai hợp lệ. */
  rhoConsolidation: number;
}

export const AGE_GROUP_POLICIES_PROPOSAL: Record<AgeGroupId, AgeGroupPolicy> = {
  // Nhóm nhỏ tuổi: thận trọng — P chỉ sau nền R vững, trần P liên tiếp thấp.
  g7_9: {
    ageGroup: "g7_9",
    allowedTargets: ["R", "P"],
    minCompletedReceptive: 3,
    minPredictedRecallForProductive: 0.75,
    maxConsecutiveProductive: 1,
    rhoConsolidation: 0.85,
  },
  g11_12: {
    ageGroup: "g11_12",
    allowedTargets: ["R", "P"],
    minCompletedReceptive: 2,
    minPredictedRecallForProductive: 0.7,
    maxConsecutiveProductive: 2,
    rhoConsolidation: 0.8,
  },
  g15_16: {
    ageGroup: "g15_16",
    allowedTargets: ["R", "P"],
    minCompletedReceptive: 2,
    minPredictedRecallForProductive: 0.65,
    maxConsecutiveProductive: 2,
    rhoConsolidation: 0.75,
  },
  // Người trưởng thành: nới ngưỡng sớm nhất có thể biện minh được.
  g18_19: {
    ageGroup: "g18_19",
    allowedTargets: ["R", "P"],
    minCompletedReceptive: 2,
    minPredictedRecallForProductive: 0.6,
    maxConsecutiveProductive: 3,
    rhoConsolidation: 0.7,
  },
};

/** Trạng thái cần cho quyết định HOW — tất cả phải có trước t. */
export interface RptsLearnerItemState {
  predictedRecall: number;          // p̂ ∈ [0,1]
  completedReceptive: number;       // số lượt R hoàn tất của mục này
  consecutiveProductive: number;    // số lượt P liên tiếp gần nhất (0..n)
}

export interface RptsDecision {
  target: TaskTarget;
  policyVersion: string;
  decisionAt: string;
  ageGroup: AgeGroupId;
  validTargets: TaskTarget[];       // Q hiệu lực sau khi áp ràng buộc
  /** Giải thích kiểm toán được — ghi nguyên nhân từng mục tiêu bị loại. */
  reasons: {
    R?: string;
    P?: string;
  };
  reason: string;
}

export interface RptsInput {
  decisionAt: string;               // ISO
  ageGroup: AgeGroupId;
  state: RptsLearnerItemState;
  /** Mục này có được duyệt cho P không (giáo viên có thể khóa P cho một số mục). */
  productiveApprovedForItem?: boolean; // mặc định true
  policy?: AgeGroupPolicy;               // mặc định theo ageGroup trong bảng proposal
  policyVersion?: string;                // mặc định RPTS_POLICY_VERSION
}

function clamp01(x: number): number {
  return Math.min(Math.max(x, 0), 1);
}

/**
 * Hàm quyết định HOW. Không bao giờ trả tập rỗng: nếu "R" không nằm trong
 * allowedTargets và "P" cũng không hợp lệ → vẫn trả R kèm reason cảnh báo
 * (caller phải ghi cờ này vào audit; về mặt sư phạm đây là lỗi cấu hình
 * ngân hàng, không phải quyết định bình thường).
 */
export function rptsDecide(input: RptsInput): RptsDecision {
  const policy = input.policy ?? AGE_GROUP_POLICIES_PROPOSAL[input.ageGroup];
  const policyVersion = input.policyVersion ?? RPTS_POLICY_VERSION;
  const { state } = input;
  const pApproved = input.productiveApprovedForItem ?? true;
  const pHat = clamp01(state.predictedRecall);

  const reasons: RptsDecision["reasons"] = {};
  const valid: TaskTarget[] = [];

  // --- R ---
  if (policy.allowedTargets.includes("R")) {
    valid.push("R");
    reasons.R = "R ∈ Q^ok của nhóm tuổi.";
  } else {
    reasons.R = "R không nằm trong tập mục tiêu được duyệt cho nhóm tuổi này.";
  }

  // --- P: phải qua đủ 4 điều kiện ---
  const pFailures: string[] = [];
  if (!policy.allowedTargets.includes("P")) pFailures.push("P ∉ Q^ok nhóm tuổi");
  if (!pApproved) pFailures.push("mục này bị giáo viên khóa P");
  if (state.completedReceptive < policy.minCompletedReceptive)
    pFailures.push(
      `completedReceptive=${state.completedReceptive} < ${policy.minCompletedReceptive}`,
    );
  if (pHat < policy.minPredictedRecallForProductive)
    pFailures.push(
      `p̂=${pHat.toFixed(3)} < ${policy.minPredictedRecallForProductive}`,
    );
  if (state.consecutiveProductive >= policy.maxConsecutiveProductive)
    pFailures.push(
      `consecutiveProductive=${state.consecutiveProductive} ≥ ${policy.maxConsecutiveProductive}`,
    );

  if (pFailures.length === 0) {
    valid.push("P");
    reasons.P = "P hợp lệ: đủ lượt R nền, p̂ đủ cao, chưa chạm trần P liên tiếp.";
  } else {
    reasons.P = `P bị loại: ${pFailures.join("; ")}.`;
  }

  let target: TaskTarget;
  let reason: string;
  if (valid.length === 1) {
    target = valid[0];
    reason = `Chỉ còn một mục tiêu hợp lệ: ${target}.`;
  } else if (valid.length === 0) {
    // Cấu hình lỗi — không được xảy ra với ngân hàng đã duyệt đúng.
    target = "R";
    reason =
      "CẢNH BÁO: không mục tiêu nào hợp lệ (lỗi cấu hình Q^ok). " +
      "Fallback về R; cần giáo viên kiểm tra ngân hàng mục tiêu.";
  } else {
    // Cả hai hợp lệ: P khi mục ở pha củng cố, R khi đang học.
    target = pHat >= policy.rhoConsolidation ? "P" : "R";
    reason =
      `Cả R và P đều hợp lệ; p̂=${pHat.toFixed(3)} ` +
      `${pHat >= policy.rhoConsolidation ? "≥" : "<"} rhoConsolidation=${policy.rhoConsolidation} ` +
      `→ chọn ${target} (P ưu tiên cho mục củng cố, R cho mục đang học).`;
  }

  return {
    target,
    policyVersion,
    decisionAt: input.decisionAt,
    ageGroup: input.ageGroup,
    validTargets: valid,
    reasons,
    reason,
  };
}
