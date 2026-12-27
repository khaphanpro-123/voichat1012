import { randomBytes, randomUUID, createHash } from "crypto";
import { studyModels, requireLongitudinalIsolation } from "./studyStore";
import { validateStudyProtocol, studyDate, practiceCoverage, type StudyProtocolManifest } from "./studyProtocol";
import { hashStudyProtocol } from "./studyProtocolHash";
import { admissionModel } from "./admissionStore";
import { validateAdmissionEvidence, invitationDigest } from "./admission";
import { assessmentModels } from "./assessmentStore";
import { getResearchModels } from "./researchDbModels";
import { getAgeAssessment, hashAssessmentForm } from "./ageAssessments";
import { getAgeVocabulary } from "./ageVocabularyBank";
import { materialReviewModel, reviewScope } from "./materialApprovalStore";
import { isApproved, materialHash } from "./materialApproval";
import { getParticipantStudyEpoch, issueParticipantToken, TOKEN_TTL_SECS } from "./participantAuth";

const reference = (v: unknown) => typeof v === "string" && v.trim().length >= 3 && v.length <= 200 && !/[\r\n]/.test(v);
export type StudyContext = { allocation: any; protocol: any; manifest: StudyProtocolManifest; admission: any };
export async function studyDependencies() { requireLongitudinalIsolation(); return {
  ...await studyModels(), ...await getResearchModels(), ...await assessmentModels(), Admission: await admissionModel(),
}; }
export async function studyTransaction<T>(models: any, action: (session: any) => Promise<T>): Promise<T> {
  const session = await models.Allocation.db.startSession();
  try { return await session.withTransaction(() => action(session)); } finally { await session.endSession(); }
}
export async function lockStudyContext(person: any, authorization: string | null, session: any): Promise<StudyContext | null> {
  if (!person.studyAllocationId) return null;
  requireLongitudinalIsolation();
  const { Allocation, Protocol } = await studyModels();
  const Admission = await admissionModel();
  const { Participant } = await getResearchModels();
  const epoch = getParticipantStudyEpoch(authorization);
  const allocation = await Allocation.findOne({ allocationId: person.studyAllocationId, participantCode: person.participantCode, status: "claimed", credentialEpoch: epoch }).session(session).lean() as any;
  if (!epoch || !allocation || allocation.condition !== person.condition || allocation.protocolHash !== person.studyProtocolHash || allocation.ageGroup !== person.ageGroup) throw new Error("Study credential revoked or mismatched");
  const protocol = await Protocol.findOne({ protocolHash: allocation.protocolHash, status: "approved" }).session(session).lean() as any;
  if (!protocol || hashStudyProtocol(protocol.manifest) !== allocation.protocolHash) throw new Error("Protocol changed or revoked");
  validateStudyProtocol(protocol.manifest);
  const admission = await Admission.findOne({ admissionId: allocation.admissionId, participantCode: person.participantCode, status: "claimed" }).session(session).lean() as any;
  if (!admission) throw new Error("Admission revoked or withdrawn");
  // Mongo transactions do not support concurrent operations on one session.
  const checks = [
    await Participant.updateOne({ participantCode: person.participantCode, studyAllocationId: person.studyAllocationId, dropoutAt: { $exists: false } }, { $inc: { assessmentUseChecks: 1 } }, { session }),
    await Allocation.updateOne({ _id: allocation._id, status: "claimed", credentialEpoch: epoch, revision: allocation.revision }, { $inc: { useChecks: 1 } }, { session }),
    await Protocol.updateOne({ _id: protocol._id, status: "approved", protocolHash: allocation.protocolHash }, { $inc: { useChecks: 1 } }, { session }),
    await Admission.updateOne({ _id: admission._id, status: "claimed", revision: admission.revision }, { $inc: { useChecks: 1 } }, { session }),
  ];
  if (checks.some(r => !r.matchedCount)) throw new Error("Study authority changed");
  return { allocation, protocol, manifest: protocol.manifest, admission };
}
export async function lockStudyMaterials(manifest: StudyProtocolManifest, session: any) {
  const Model = await materialReviewModel();
  const reviews = await Model.find(reviewScope(manifest.ageGroup)).session(session).lean() as any[];
  const words = getAgeVocabulary(manifest.ageGroup);
  for (const word of words) {
    const binding = manifest.materials.find(m => m.itemId === word.id), review = reviews.find(r => r.itemId === word.id);
    if (!binding || binding.senseId !== word.senseId || binding.contentHash !== materialHash(word) || !isApproved(word, review, manifest.ageGroup) || binding.revision !== review.revision ||
      manifest.commonHow.taskCycle.some(t => !review.allowedTypes.includes(t))) throw new Error("Frozen curriculum approval changed");
    const locked = await Model.updateOne({ _id: review._id, revision: binding.revision, status: "approved" }, { $inc: { useChecks: 1 } }, { session });
    if (!locked.matchedCount) throw new Error("Material approval changed");
  }
  return { words, reviews };
}
export async function freezeStudyProtocol(body: any, actor: string, m: any) {
  requireLongitudinalIsolation();
  if (body.confirmApprovedExternalProtocol !== true || !reference(body.externalApprovalRef)) throw new Error("External approved-protocol attestation required");
  validateStudyProtocol(body.manifest);
  const hash = hashStudyProtocol(body.manifest);
  return studyTransaction(m, async session => {
    const existing = await m.Protocol.findOne({ protocolHash: hash }).session(session).lean();
    if (existing) { if (existing.status !== "approved" || existing.approvedBy !== actor) throw new Error("Protocol unavailable"); return { protocolHash: hash, idempotent: true }; }
    await lockStudyMaterials(body.manifest, session);
    for (const stage of ["A", "B", "C"] as const) {
      const form = getAgeAssessment(body.manifest.ageGroup, stage), formHash = hashAssessmentForm(form);
      const approval = await m.Approval.findOne({ formId: form.formId, formHash, status: "approved" }).session(session).lean();
      if (!approval || !approval.reviewedBy || body.manifest.forms[stage] !== formHash) throw new Error("All three complete forms must be reviewed");
      if (!(await m.Approval.updateOne({ _id: approval._id, revision: approval.revision, status: "approved" }, { $inc: { useChecks: 1 } }, { session })).matchedCount) throw new Error("Form changed");
    }
    await m.Protocol.create([{ protocolHash: hash, manifest: body.manifest, status: "approved", externalApprovalRef: body.externalApprovalRef, approvedBy: actor, approvedAt: new Date() }], { session });
    return { protocolHash: hash, status: "approved", meaning: "teacher-attested external protocol; not system verification of ethics or scientific validity" };
  });
}
export function publicStudyAllocation(a: any) { return {
  allocationId: a.allocationId, participantCode: a.participantCode, admissionId: a.admissionId, baselineReceiptId: a.baselineReceiptId,
  protocolHash: a.protocolHash, ageGroup: a.ageGroup, condition: a.condition, assignmentRecordRef: a.assignmentRecordRef,
  status: a.status, revision: a.revision, practiceOpensAt: a.practiceOpensAt, practiceClosesAt: a.practiceClosesAt,
  practiceCompletedAt: a.practiceCompletedAt, baselineCompletedAt: a.baselineCompletedAt,
}; }
export async function allocateStudy(body: any, actor: string, m: any, now = new Date()) {
  requireLongitudinalIsolation();
  if (!reference(body.requestId) || !reference(body.assignmentRecordRef) || !["hlr", "dart"].includes(body.condition)) throw new Error("Explicit external assignment record required");
  const opens = studyDate(body.practiceOpensAt), closes = studyDate(body.practiceClosesAt), expires = studyDate(body.handoffExpiresAt);
  return studyTransaction(m, async session => {
    const existing = await m.Allocation.findOne({ admissionId: body.admissionId }).session(session).lean() as any;
    if (existing) {
      if (existing.allocatedBy !== actor || existing.requestId !== body.requestId || existing.protocolHash !== body.protocolHash || existing.condition !== body.condition || existing.assignmentRecordRef !== body.assignmentRecordRef || new Date(existing.practiceOpensAt).getTime() !== opens.getTime() || new Date(existing.practiceClosesAt).getTime() !== closes.getTime()) throw new Error("Admission already allocated; reassignment prohibited");
      return { allocation: publicStudyAllocation(existing), idempotent: true, handoffAvailable: false };
    }
    if (opens < now || closes <= opens || expires <= now || expires > closes || expires.getTime() - now.getTime() > 7 * 86400000) throw new Error("Invalid explicit practice/handoff windows");
    const admission = await m.Admission.findOne({ admissionId: body.admissionId, status: "claimed", baselineCompletedAt: { $exists: true } }).session(session).lean() as any;
    if (!admission || admission.provisionedBy !== actor) throw new Error("Actual completed baseline admission required");
    validateAdmissionEvidence(admission.ageGroup, admission.evidence, now);
    const baseline = await m.Receipt.findOne({ participantCode: admission.participantCode, admissionId: admission.admissionId, subjectType: "admission", stage: "A", submittedAt: { $exists: true } }).session(session).lean() as any;
    const protocol = await m.Protocol.findOne({ protocolHash: body.protocolHash, status: "approved" }).session(session).lean() as any;
    if (!baseline || !protocol || protocol.approvedBy !== actor || baseline.ageGroup !== admission.ageGroup || protocol.manifest.ageGroup !== admission.ageGroup || hashStudyProtocol(protocol.manifest) !== body.protocolHash || baseline.formHash !== protocol.manifest.forms.A || new Date(baseline.submittedAt) > now || opens <= new Date(baseline.submittedAt)) throw new Error("Baseline/protocol linkage mismatch");
    validateStudyProtocol(protocol.manifest);
    if (closes.getTime() + (protocol.manifest.assessment.delayedAfterHours + protocol.manifest.assessment.delayedWindowHours) * 3600000 - now.getTime() >= TOKEN_TTL_SECS * 1000) throw new Error("Explicit study calendar exceeds credential lifetime");
    await lockStudyMaterials(protocol.manifest, session);
    if (!(await m.Admission.updateOne({ _id: admission._id, status: "claimed", revision: admission.revision }, { $inc: { useChecks: 1 } }, { session })).matchedCount ||
      !(await m.Protocol.updateOne({ _id: protocol._id, status: "approved" }, { $inc: { useChecks: 1 } }, { session })).matchedCount) throw new Error("Authority changed");
    const allocationId = randomUUID(), invitation = randomBytes(32).toString("base64url");
    const [allocation] = await m.Allocation.create([{ allocationId, requestId: body.requestId, admissionId: admission.admissionId, participantCode: admission.participantCode,
      baselineReceiptId: baseline.receiptId, baselineCompletedAt: baseline.submittedAt, protocolHash: body.protocolHash, ageGroup: admission.ageGroup,
      condition: body.condition, assignmentRecordRef: body.assignmentRecordRef, practiceOpensAt: opens, practiceClosesAt: closes,
      status: "allocated", credentialEpoch: 1, invitationDigest: invitationDigest(invitation), handoffExpiresAt: expires, revision: 1,
      allocatedBy: actor, allocatedAt: now, audit: [{ action: "allocated", at: now, actor, assignmentRecordRef: body.assignmentRecordRef }] }], { session });
    await m.Participant.create([{ participantCode: admission.participantCode, condition: body.condition, ageGroup: admission.ageGroup,
      studyAllocationId: allocationId, studyProtocolHash: body.protocolHash, admissionId: admission.admissionId, baselineReceiptId: baseline.receiptId, enrolledAt: now }], { session });
    return { allocation: publicStudyAllocation(allocation), invitation, handoffAvailable: true, claimPath: "/api/research/study-access/claim" };
  });
}
export async function claimStudyHandoff(invitation: unknown, m: any, now = new Date()) {
  requireLongitudinalIsolation();
  if (typeof invitation !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(invitation)) throw new Error("Invalid handoff");
  return studyTransaction(m, async session => {
    const allocation = await m.Allocation.findOne({ invitationDigest: invitationDigest(invitation), status: "allocated", handoffExpiresAt: { $gt: now } }).session(session).lean() as any;
    if (!allocation) throw new Error("Handoff unavailable");
    const protocol = await m.Protocol.findOne({ protocolHash: allocation.protocolHash, status: "approved" }).session(session).lean() as any;
    const admission = await m.Admission.findOne({ admissionId: allocation.admissionId, status: "claimed" }).session(session).lean() as any;
    if (!protocol || !admission || hashStudyProtocol(protocol.manifest) !== allocation.protocolHash) throw new Error("Authority revoked");
    if (!(await m.Protocol.updateOne({ _id: protocol._id, status: "approved" }, { $inc: { useChecks: 1 } }, { session })).matchedCount ||
      !(await m.Admission.updateOne({ _id: admission._id, status: "claimed", revision: admission.revision }, { $inc: { useChecks: 1 } }, { session })).matchedCount) throw new Error("Authority changed");
    const participantToken = issueParticipantToken(allocation.participantCode, allocation.credentialEpoch);
    const result = await m.Allocation.updateOne({ _id: allocation._id, status: "allocated", credentialEpoch: allocation.credentialEpoch },
      { $set: { status: "claimed", claimedAt: now }, $unset: { invitationDigest: 1 }, $inc: { revision: 1 }, $push: { audit: { action: "claimed", at: now } } }, { session });
    if (!result.modifiedCount) throw new Error("Handoff already consumed");
    return { participantToken, participantCode: allocation.participantCode, scope: "study-participant", journeyUrl: "/research/journey", credentialEpoch: allocation.credentialEpoch };
  });
}
export async function completeStudyPractice(body: any, actor: string, m: any, now = new Date()) {
  return studyTransaction(m, async session => {
    const allocation = await m.Allocation.findOne({ allocationId: body.allocationId, status: "claimed" }).session(session).lean() as any;
    if (!allocation || allocation.allocatedBy !== actor || allocation.revision !== body.revision || allocation.practiceCompletedAt || now < new Date(allocation.practiceClosesAt)) throw new Error("Practice cannot be closed yet");
    const protocol = await m.Protocol.findOne({ protocolHash: allocation.protocolHash, status: "approved" }).session(session).lean() as any;
    const admission = await m.Admission.findOne({ admissionId: allocation.admissionId, status: "claimed" }).session(session).lean() as any;
    if (!protocol || !admission || hashStudyProtocol(protocol.manifest) !== allocation.protocolHash) throw new Error("Authority revoked");
    validateStudyProtocol(protocol.manifest);
    await lockStudyMaterials(protocol.manifest, session);
    const logs = await m.ReviewLog.find({ userId: allocation.participantCode, studyAllocationId: allocation.allocationId, protocolHash: allocation.protocolHash, createdAt: { $lt: now } }).session(session).lean();
    const counts: Record<string, number> = {};
    logs.forEach((r: any) => { if (r.recall === 0 || r.recall === 1) counts[r.vocabularyId] = (counts[r.vocabularyId] ?? 0) + 1; });
    if (!practiceCoverage(protocol.manifest, counts)) throw new Error("Required completed practice not reached for every target");
    if ((await m.PracticeResponse.find({ allocationId: allocation.allocationId, status: "pending" }).session(session).lean()).length) throw new Error("Human practice ratings still pending");
    if (!(await m.Protocol.updateOne({ _id: protocol._id, status: "approved" }, { $inc: { useChecks: 1 } }, { session })).matchedCount ||
      !(await m.Admission.updateOne({ _id: admission._id, status: "claimed", revision: admission.revision }, { $inc: { useChecks: 1 } }, { session })).matchedCount) throw new Error("Authority changed");
    const result = await m.Allocation.updateOne({ _id: allocation._id, status: "claimed", revision: body.revision, practiceCompletedAt: { $exists: false } },
      { $set: { practiceCompletedAt: now }, $inc: { revision: 1 }, $push: { audit: { action: "practice-completed", at: now, actor, counts } } }, { session });
    if (!result.modifiedCount) throw new Error("Practice milestone changed");
    return { success: true, practiceCompletedAt: now, revision: body.revision + 1 };
  });
}
export async function changeStudyAccess(body: any, actor: string, m: any, now = new Date()) {
  return studyTransaction(m, async session => {
    const a = await m.Allocation.findOne({ allocationId: body.allocationId }).session(session).lean() as any;
    if (!a || (body.action === "withdraw" ? a.participantCode !== actor : a.allocatedBy !== actor) || a.revision !== body.revision || ["revoked", "withdrawn"].includes(a.status)) throw new Error("Allocation changed or closed");
    const reissue = body.action === "reissue";
    const expires = reissue ? studyDate(body.handoffExpiresAt) : null;
    if (expires && (expires <= now || expires.getTime() - now.getTime() > 7 * 86400000)) throw new Error("Invalid explicit handoff window");
    const invitation = reissue ? randomBytes(32).toString("base64url") : null;
    const result = await m.Allocation.updateOne({ _id: a._id, revision: body.revision, status: a.status },
      { $set: { status: reissue ? "allocated" : body.action === "withdraw" ? "withdrawn" : "revoked", ...(invitation ? { invitationDigest: invitationDigest(invitation), handoffExpiresAt: expires } : {}) },
        ...(!invitation ? { $unset: { invitationDigest: 1 } } : {}), $inc: { revision: 1, credentialEpoch: 1 }, $push: { audit: { action: body.action, actor, at: now } } }, { session });
    if (!result.modifiedCount) throw new Error("Allocation changed");
    if (!reissue) await m.Participant.updateOne({ participantCode: a.participantCode, studyAllocationId: a.allocationId }, { $set: { dropoutAt: now, dropoutReason: body.action } }, { session });
    return { success: true, revision: body.revision + 1, ...(invitation ? { invitation, claimPath: "/api/research/study-access/claim" } : {}) };
  });
}
