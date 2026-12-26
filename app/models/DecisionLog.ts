import mongoose, { Schema, Document } from "mongoose";

/**
 * DecisionLog — nhật ký kiểm toán các quyết định WHEN / WHAT / HOW.
 *
 * Theo bản thảo §3.2–3.3 và §5: "Đầu ra đề xuất, hành động giáo viên duyệt
 * hoặc sửa, hành động cuối được giao và mức tiếp xúc thực tế là các sự kiện
 * khác nhau." Model này lưu RIÊNG từng lớp:
 *
 *   proposedAction  — máy đề xuất (ACIS/RPTS/DART)
 *   teacherReview   — giáo viên duyệt / sửa / từ chối (nếu có)
 *   finalAction     — hành động thực sự được giao
 *   servedAt        — thời điểm giao; exposure thực tế ghi ở ReviewLog
 *
 * candidateSnapshot giữ TOÀN BỘ tập ứng viên + điểm tại mốc quyết định để
 * kiểm chứng "hệ thống đã chọn đúng trong tập hợp lệ" — yêu cầu §5.2.
 */
export type DecisionType = "WHEN" | "WHAT" | "HOW";
export type TeacherReviewStatus = "pending" | "approved" | "modified" | "rejected";

export interface ICandidateSnapshotEntry {
  itemId: string;
  senseId?: string;
  score?: number;
  [k: string]: unknown;
}

export interface IDecisionLog extends Document {
  decisionId: string;                 // uuid — idempotency key phía server
  participantCode: string;            // P0001… (không phải userId app)
  sessionId?: string;
  decisionType: DecisionType;
  itemId?: string;                    // mục liên quan (WHAT/HOW); WHEN có thể trống
  senseId?: string;

  decisionAt: Date;                   // mốc hệ thống ra quyết định
  snapshotCutoff: Date;               // dữ liệu chỉ gồm trường có sẵn TRƯỚC mốc này
  policyName: string;                 // "acis" | "rpts" | "dart-schedule"
  policyVersion: string;              // vd "acis@1.0.0"
  weightsVersion?: string;

  proposedAction: Record<string, unknown>;   // toàn bộ AcisDecision/RptsDecision
  candidateSnapshot?: ICandidateSnapshotEntry[]; // cap kích thước khi ghi

  teacherReview?: {
    status: TeacherReviewStatus;
    decidedBy?: string;              // giáo viên phụ trách (không phải participant)
    decidedAt?: Date;
    note?: string;
    finalAction?: Record<string, unknown>; // hành động sau khi giáo viên sửa
  };

  finalAction?: Record<string, unknown>;    // = teacherReview.finalAction || proposedAction
  materialVersion?: string;
  reason?: string;

  createdAt: Date;
}

const CandidateSnapshotSchema = new Schema<ICandidateSnapshotEntry>(
  { _id: false },
  { strict: false },
);

const DecisionLogSchema = new Schema<IDecisionLog>(
  {
    decisionId: { type: String, required: true, unique: true, index: true },
    participantCode: { type: String, required: true, index: true },
    sessionId: { type: String, index: true },
    decisionType: { type: String, enum: ["WHEN", "WHAT", "HOW"], required: true },
    itemId: { type: String, index: true },
    senseId: { type: String },

    decisionAt: { type: Date, required: true },
    snapshotCutoff: { type: Date, required: true },
    policyName: { type: String, required: true },
    policyVersion: { type: String, required: true },
    weightsVersion: { type: String },

    proposedAction: { type: Schema.Types.Mixed, required: true },
    candidateSnapshot: { type: [CandidateSnapshotSchema], default: undefined },

    teacherReview: {
      status: {
        type: String,
        enum: ["pending", "approved", "modified", "rejected"],
        default: "pending",
      },
      decidedBy: String,
      decidedAt: Date,
      note: String,
      finalAction: { type: Schema.Types.Mixed },
    },

    finalAction: { type: Schema.Types.Mixed },
    materialVersion: { type: String },
    reason: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

DecisionLogSchema.index({ participantCode: 1, decisionAt: -1 });
DecisionLogSchema.index({ decisionType: 1, decisionAt: -1 });
DecisionLogSchema.index({ "teacherReview.status": 1, decisionAt: -1 });

export default (mongoose.models.DecisionLog as mongoose.Model<IDecisionLog>) ||
  mongoose.model<IDecisionLog>("DecisionLog", DecisionLogSchema);
