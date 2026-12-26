import mongoose from "mongoose";
import { connectResearchDB } from "./researchDb";
import { MATERIAL_VERSION, STUDY_ID, type MaterialReview } from "./materialApproval";

const schema = new mongoose.Schema({
  studyId: { type: String, required: true }, itemId: { type: String, required: true },
  ageGroup: { type: String, enum: ["g7_9", "g11_12", "g15_16", "g18_19"], required: true },
  materialVersion: { type: String, required: true }, contentHash: { type: String, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected", "revoked"], required: true },
  tasks: { type: [mongoose.Schema.Types.Mixed], required: true }, allowedTypes: [Number],
  reviewedBy: String, reviewedAt: Date, note: String, revision: { type: Number, required: true },
  audit: [mongoose.Schema.Types.Mixed],
  useChecks: { type: Number, default: 0 },
}, { timestamps: true });
schema.index({ studyId: 1, itemId: 1, ageGroup: 1, materialVersion: 1 }, { unique: true });
export async function materialReviewModel() {
  const conn = await connectResearchDB();
  return conn.models.MaterialReview ?? conn.model("MaterialReview", schema);
}
export const reviewScope = (ageGroup: string) => ({ studyId: STUDY_ID, materialVersion: MATERIAL_VERSION, ageGroup });
export async function reviewsForAge(ageGroup: string): Promise<MaterialReview[]> {
  const Model = await materialReviewModel();
  return await Model.find(reviewScope(ageGroup)).lean() as unknown as MaterialReview[];
}
