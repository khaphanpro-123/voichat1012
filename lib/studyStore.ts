import mongoose from "mongoose";
import { connectResearchDB } from "./researchDb";
export function requireLongitudinalIsolation() {
  if (process.env.DART_RESEARCH_ENABLED !== "true" || process.env.RESEARCH_LONGITUDINAL_ENABLED !== "true") throw new Error("Longitudinal study disabled");
  const db = process.env.RESEARCH_MONGO_DB;
  if (!process.env.RESEARCH_MONGO_URI || !db || db.toLowerCase() === (process.env.MONGO_DB ?? "viettalk").toLowerCase()) throw new Error("Explicit isolated study database required");
}
/** This is only an early fail-closed gate, never token authentication. The
 * participant signature and database epoch are verified separately. */
export function requireStudyCredentialEnvironment(header: string | null) {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1]; if (!token) return;
  let payload: any; try { payload = JSON.parse(Buffer.from(token.slice(0, token.indexOf(".")), "base64url").toString("utf8")); } catch { return; }
  if (payload.scope === "study-participant") requireLongitudinalIsolation();
}
const protocolSchema = new mongoose.Schema({ protocolHash: { type: String, unique: true, required: true, immutable: true }, manifest: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  status: { type: String, enum: ["approved", "revoked"], required: true }, externalApprovalRef: String, approvedBy: String, approvedAt: Date, useChecks: { type: Number, default: 0 } }, { timestamps: true, collection: "studyprotocols" });
const allocationSchema = new mongoose.Schema({ allocationId: { type: String, unique: true, required: true }, requestId: { type: String, unique: true, required: true },
  admissionId: { type: String, unique: true, required: true }, participantCode: { type: String, unique: true, required: true }, baselineReceiptId: String,
  protocolHash: { type: String, required: true }, ageGroup: String, condition: { type: String, enum: ["hlr", "dart"], required: true }, assignmentRecordRef: String,
  status: { type: String, enum: ["allocated", "claimed", "revoked", "withdrawn"], required: true },
  practiceOpensAt: Date, practiceClosesAt: Date, practiceCompletedAt: Date, baselineCompletedAt: Date,
  invitationDigest: { type: String, select: false }, handoffExpiresAt: Date, credentialEpoch: Number, claimedAt: Date,
  allocatedBy: String, allocatedAt: Date, revision: Number, useChecks: { type: Number, default: 0 }, audit: [mongoose.Schema.Types.Mixed],
}, { timestamps: true, collection: "studyallocations" });
allocationSchema.index({ invitationDigest: 1 }, { unique: true, sparse: true });
const responseSchema = new mongoose.Schema({ responseId: { type: String, unique: true, required: true }, allocationId: String, participantCode: String,
  clientEventId: { type: String, unique: true, required: true }, receiptId: { type: String, unique: true, required: true }, protocolHash: String,
  vocabularyId: String, retrievalType: Number,
  sessionId: String, quality: Number, responseTimeMs: Number, elapsedMs: Number,
  status: { type: String, enum: ["pending", "graded"], required: true }, answerText: String, answerHash: String, submittedAt: Date,
  gradedAt: Date, gradedBy: String, rubricVersion: String, evidenceRef: String, recall: Number,
}, { timestamps: true, collection: "studypracticeresponses" });
export async function studyModels() { requireLongitudinalIsolation(); const c = await connectResearchDB(); return {
  Protocol: c.models.StudyProtocol ?? c.model("StudyProtocol", protocolSchema),
  Allocation: c.models.StudyAllocation ?? c.model("StudyAllocation", allocationSchema),
  PracticeResponse: c.models.StudyPracticeResponse ?? c.model("StudyPracticeResponse", responseSchema),
}; }
