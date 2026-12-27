import mongoose from "mongoose";
import { connectResearchDB } from "./researchDb";

// A form is approved in its entirety. Never apply an approval to a filtered form.
const approvalSchema = new mongoose.Schema({
  formId: { type: String, required: true, unique: true }, formHash: { type: String, required: true },
  status: { type: String, enum: ["approved", "rejected", "revoked"], required: true },
  revision: { type: Number, required: true }, reviewedBy: String, reviewedAt: Date, note: String,
  audit: [mongoose.Schema.Types.Mixed],
  useChecks: { type: Number, default: 0 },
}, { timestamps: true });
// Explicit teacher-attested milestones; no week/day schedule is inferred from age.
const planSchema = new mongoose.Schema({
  participantCode: { type: String, required: true, unique: true }, ageGroup: { type: String, required: true },
  baselineClosesAt: { type: Date, required: true }, trainingCompletedAt: Date,
  immediateWindowHours: { type: Number, required: true }, delayedAfterHours: { type: Number, required: true },
  delayedWindowHours: { type: Number, required: true },
  approvedBy: { type: String, required: true }, approvedAt: { type: Date, required: true },
  revisedBy: String, revisedAt: Date,
  curriculumLinks: [mongoose.Schema.Types.Mixed],
  milestoneSource: { type: String, required: true }, note: String, revision: { type: Number, required: true }, audit: [mongoose.Schema.Types.Mixed],
  useChecks: { type: Number, default: 0 },
}, { timestamps: true });
const receiptSchema = new mongoose.Schema({
  receiptId: { type: String, required: true, unique: true }, participantCode: { type: String, required: true },
  stage: { type: String, enum: ["A", "B", "C"], required: true }, ageGroup: String,
  condition: String,
  subjectType: String, admissionId: String, admissionEpoch: Number,
  studyAllocationId: String, protocolHash: String, baselineReceiptId: String,
  formId: String, formHash: String, formVersion: String, approvalRevision: Number, planRevision: Number,
  issuedAt: Date, expiresAt: Date, displayedAt: Date, submittedAt: Date,
  isActive: { type: Boolean, default: true }, closedReason: String,
  supportUsed: String, responses: mongoose.Schema.Types.Mixed, scoring: mongoose.Schema.Types.Mixed,
}, { timestamps: true });
receiptSchema.index({ participantCode: 1, stage: 1, isActive: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
export async function assessmentModels() {
  const c = await connectResearchDB();
  return {
    Approval: c.models.AssessmentApproval ?? c.model("AssessmentApproval", approvalSchema),
    Plan: c.models.AssessmentPlan ?? c.model("AssessmentPlan", planSchema),
    Receipt: c.models.AssessmentReceipt ?? c.model("AssessmentReceipt", receiptSchema),
  };
}
