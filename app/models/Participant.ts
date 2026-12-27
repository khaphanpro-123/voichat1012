import mongoose, { Schema, Document } from "mongoose";

/**
 * Người tham gia nghiên cứu (RCT DART vs HLR vs SM-2).
 * Tách khỏi collection `users` để không lẫn với người dùng ứng dụng thường,
 * và để pipeline nghiên cứu chỉ đọc `participants` khi export dữ liệu.
 *
 * Được tạo bởi endpoint `POST /api/research/enrol` sau khi người tham gia
 * ký consent điện tử và làm pretest CEFR.
 */
export interface IParticipant extends Document {
  participantCode: string;           // ẩn danh: "P0001", không dính userId app
  userId?: string;                   // liên kết nội bộ (đã salted-hash) để join log
  condition: "sm2" | "hlr" | "dart";
  cefrLevel?: "A2" | "B1" | "B2";
  studyAllocationId?: string;
  studyProtocolHash?: string;
  admissionId?: string;
  baselineReceiptId?: string;
  /** Nhóm tuổi theo bản thảo DART-ACIS-RPTS (tùy chọn — bắt buộc cho policy endpoint). */
  ageGroup?: "g7_9" | "g11_12" | "g15_16" | "g18_19";
  assessmentUseChecks?: number;
  /** Thông tin người giám hộ — CHỈ cho nhóm vị thành niên (g7_9, g11_12, g15_16). */
  guardianName?: string;
  guardianRelationship?: string;
  guardianConsentSignedAt?: Date;
  stratum?: string;                   // legacy only; not inferred for new studies
  enrolledAt: Date;
  consentSignedAt?: Date;
  consentDocHash?: string;
  pretestScore?: number;
  pretestCompletedAt?: Date;
  dropoutAt?: Date;                  // ngày ngừng tham gia (nếu có)
  dropoutReason?: string;
  finishedAt?: Date;                 // hoàn thành posttest trễ (tuần 10)

  // metadata theo dõi tuân thủ
  daysActive?: number;               // số ngày có ≥1 review
  totalReviews?: number;
  lastActiveAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ParticipantSchema = new Schema<IParticipant>({
  participantCode: { type: String, required: true, unique: true, index: true },
  userId: { type: String, index: { unique: true, sparse: true } },
  condition: { type: String, enum: ["sm2", "hlr", "dart"], required: true, index: true },
  cefrLevel: { type: String, enum: ["A2", "B1", "B2"], required: function(this: IParticipant) { return !this.studyAllocationId; } },
  studyAllocationId: String, studyProtocolHash: String, admissionId: String, baselineReceiptId: String,
  ageGroup: { type: String, enum: ["g7_9", "g11_12", "g15_16", "g18_19"] },
  assessmentUseChecks: { type: Number, default: 0 },
  guardianName: { type: String },
  guardianRelationship: { type: String },
  guardianConsentSignedAt: { type: Date },
  stratum: { type: String, required: function(this: IParticipant) { return !this.studyAllocationId; }, index: true },
  enrolledAt: { type: Date, required: true, default: () => new Date() },
  consentSignedAt: { type: Date, required: function(this: IParticipant) { return !this.studyAllocationId; } },
  consentDocHash: { type: String, required: function(this: IParticipant) { return !this.studyAllocationId; } },
  pretestScore: { type: Number, required: function(this: IParticipant) { return !this.studyAllocationId; }, min: 0, max: 100 },
  pretestCompletedAt: { type: Date, required: function(this: IParticipant) { return !this.studyAllocationId; } },
  dropoutAt: { type: Date },
  dropoutReason: { type: String },
  finishedAt: { type: Date },
  daysActive: { type: Number, default: 0 },
  totalReviews: { type: Number, default: 0 },
  lastActiveAt: { type: Date },
}, { timestamps: true });

ParticipantSchema.index({ condition: 1, dropoutAt: 1 });
ParticipantSchema.index({ stratum: 1, condition: 1 });

export default (mongoose.models.Participant as mongoose.Model<IParticipant>) ||
  mongoose.model<IParticipant>("Participant", ParticipantSchema);
