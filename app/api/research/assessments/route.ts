import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { verifyRequest } from "@/lib/participantAuth";
import { verifyBaselineCredential } from "@/lib/admission";
import { admissionModel } from "@/lib/admissionStore";
import { getResearchModels } from "@/lib/researchDbModels";
import { getAgeAssessment, publicAssessmentForm, hashAssessmentForm, scoreAssessment, type AssessmentAgeGroup, type AssessmentStage } from "@/lib/ageAssessments";
import { assessmentModels } from "@/lib/assessmentStore";
import { assessmentWindow } from "@/lib/assessmentPolicy";
import { requireAssessmentCurriculum } from "@/lib/assessmentCurriculum";
import { lockStudyContext } from "@/lib/studyAllocation";
import { studyStageWindow } from "@/lib/studyProtocol";
import { requireStudyCredentialEnvironment } from "@/lib/studyStore";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  if (process.env.DART_RESEARCH_ENABLED !== "true") return NextResponse.json({ message: "Not found" }, { status: 404 });
  const legacyCode = verifyRequest(req.headers.get("authorization"));
  const baseline = !legacyCode ? verifyBaselineCredential(req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]??"") : null;
  if (!legacyCode && !baseline) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try { requireStudyCredentialEnvironment(req.headers.get("authorization")); } catch { return NextResponse.json({ message: "Study disabled" }, { status: 404 }); }
  if(baseline && process.env.RESEARCH_ADMISSION_ENABLED!=="true")return NextResponse.json({message:"Admission disabled"},{status:403});
  try {
    const b = await req.json();
    if (!["issue", "display", "submit"].includes(b.action)) throw new Error("Unknown action");
    const Participant = legacyCode ? (await getResearchModels()).Participant : null;
    const Admission = baseline ? await admissionModel() : null;
    const { Approval, Plan, Receipt } = await assessmentModels();
    const session = await Receipt.db.startSession();
    try { return await session.withTransaction(async () => {
    const admission = baseline ? await Admission!.findOne({admissionId:baseline.admissionId,status:"claimed",credentialEpoch:baseline.epoch,credentialExpiresAt:{$gt:new Date()}}).session(session).lean() as any : null;
    if(baseline && !admission)return NextResponse.json({message:"Admission unavailable"},{status:403});
    const person = admission ? {participantCode:admission.participantCode,ageGroup:admission.ageGroup,condition:"unallocated"} : await Participant!.findOne({ participantCode:legacyCode }).session(session).lean() as any;
    if (!person || person.dropoutAt || !person.ageGroup) return NextResponse.json({ message: "Participant unavailable" }, { status: 403 });
    const longitudinal = !admission && person.studyAllocationId ? await lockStudyContext(person, req.headers.get("authorization"), session) : null;
    const participantCode = person.participantCode;
    const activePerson = admission ? await Admission!.updateOne({_id:admission._id,status:"claimed",credentialEpoch:baseline!.epoch},{$inc:{useChecks:1}},{session}) : await Participant!.updateOne({ participantCode, dropoutAt: { $exists: false } }, { $inc: { assessmentUseChecks: 1 } }, { session });
    if (!activePerson.matchedCount) return NextResponse.json({ message: "Participant unavailable" }, { status: 403 });
    const plan = await Plan.findOne({ participantCode }).session(session).lean() as any;
    if (!plan || plan.ageGroup !== person.ageGroup) throw new Error("Approved assessment schedule required");
    const now = new Date();
    const version = getAgeAssessment(person.ageGroup as AssessmentAgeGroup, "A").version;
    const prior = await Receipt.find({ participantCode, ageGroup: person.ageGroup, condition: person.condition,
      formVersion: version, submittedAt: { $exists: true } }).session(session).lean();
    let receipt: any = null;
    let stage: AssessmentStage;
    if (b.action === "issue") {
      if (!["A", "B", "C"].includes(b.stage)) throw new Error("Invalid stage");
      stage = b.stage;
    } else {
      receipt = await Receipt.findOne({ participantCode, receiptId: b.receiptId }).session(session).lean();
      if (!receipt) return NextResponse.json({ message: "Unknown assessment receipt" }, { status: 403 });
      stage = receipt.stage;
    }
    if(baseline && stage!=="A")return NextResponse.json({message:"Baseline credential cannot access practice or posttests"},{status:403});
    if (longitudinal && stage === "A") throw new Error("Actual admission baseline is already linked");
    if (longitudinal && prior.some((x: any) => x.stage === stage)) throw new Error("Assessment already submitted");
    let linkedBaseline: any = null;
    if (longitudinal) {
      linkedBaseline = await Receipt.findOne({ receiptId: longitudinal.allocation.baselineReceiptId, participantCode, admissionId: longitudinal.allocation.admissionId, stage: "A", submittedAt: { $exists: true } }).session(session).lean();
      if (!linkedBaseline || linkedBaseline.formHash !== longitudinal.manifest.forms.A) throw new Error("Authentic admission baseline required");
    }
    const window = longitudinal ? studyStageWindow(longitudinal.manifest, stage as "B" | "C", now, longitudinal.allocation, { baselineCompletedAt: linkedBaseline.submittedAt }) : assessmentWindow(plan, stage, now, prior.map((x: any) => x.stage));
    const form = getAgeAssessment(person.ageGroup as AssessmentAgeGroup, stage);
    const formHash = hashAssessmentForm(form);
    if (longitudinal && formHash !== longitudinal.manifest.forms[stage]) throw new Error("Frozen assessment form changed");
    await requireAssessmentCurriculum(form, plan.curriculumLinks, session);
    const approval = await Approval.findOne({ formId: form.formId }).session(session).lean() as any;
    if (!approval || approval.status !== "approved" || approval.formHash !== formHash || !approval.reviewedBy) throw new Error("Whole-form teacher approval required");
    // Write-lock the reviewed revision and plan, preventing revocation races
    // between eligibility checks and receipt issue/submission.
    const lockedApproval = await Approval.updateOne({ _id: approval._id, revision: approval.revision, status: "approved" }, { $inc: { useChecks: 1 } }, { session });
    const lockedPlan = await Plan.updateOne({ _id: plan._id, revision: plan.revision }, { $inc: { useChecks: 1 } }, { session });
    if (!lockedApproval.matchedCount || !lockedPlan.matchedCount) throw new Error("Review/plan changed");
    if (b.action === "issue") {
      receipt = await Receipt.findOne({ participantCode, stage, isActive: true }).session(session).lean();
      if (receipt && ((admission && receipt.admissionEpoch!==baseline!.epoch) || receipt.ageGroup !== person.ageGroup || receipt.condition !== person.condition || receipt.formHash !== formHash || receipt.approvalRevision !== approval.revision || receipt.planRevision !== plan.revision)) {
        await Receipt.updateOne({ _id: receipt._id }, { $set: { isActive: false, closedReason: "superseded-before-submission" } }, { session });
        receipt = null;
      }
      if (!receipt) [receipt] = await Receipt.create([{ receiptId: randomUUID(), participantCode, stage, ageGroup: person.ageGroup, condition: person.condition,
        ...(longitudinal ? { studyAllocationId: longitudinal.allocation.allocationId, protocolHash: longitudinal.allocation.protocolHash, baselineReceiptId: longitudinal.allocation.baselineReceiptId } : {}),
        ...(admission?{subjectType:"admission",admissionId:admission.admissionId,admissionEpoch:baseline!.epoch}:{subjectType:"participant"}),
        formId: form.formId, formHash, formVersion: form.version, approvalRevision: approval.revision,
        planRevision: plan.revision, issuedAt: now, expiresAt: window.closesAt, isActive: true }], { session });
    }
    if ((admission && (receipt.admissionId!==admission.admissionId || receipt.admissionEpoch!==baseline!.epoch)) || receipt.isActive !== true || receipt.submittedAt || receipt.formHash !== formHash || receipt.ageGroup !== person.ageGroup || receipt.condition !== person.condition ||
      receipt.approvalRevision !== approval.revision || receipt.planRevision !== plan.revision || new Date(receipt.expiresAt) <= now) throw new Error("Stale or completed assessment receipt");
    if (b.action === "issue") return NextResponse.json({ success: true, receiptId: receipt.receiptId, form: publicAssessmentForm(form), expiresAt: receipt.expiresAt });
    if (b.action === "display") {
      await Receipt.updateOne({ receiptId: receipt.receiptId, displayedAt: { $exists: false } }, { $set: { displayedAt: now } }, { session });
      return NextResponse.json({ success: true });
    }
    if (!receipt.displayedAt || new Date(receipt.displayedAt) < new Date(receipt.issuedAt)) throw new Error("Display event required");
    if (process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES !== "true") throw new Error("Response storage authorization required");
    if (!["none", "interface-only"].includes(b.supportUsed)) throw new Error("Record permitted support explicitly");
    const score = scoreAssessment(form, { formVersion: receipt.formVersion, formHash: receipt.formHash, responses: b.responses });
    const gradedAt = new Date();
    const result = await Receipt.updateOne({ receiptId: receipt.receiptId, participantCode, submittedAt: { $exists: false } },
      { $set: { submittedAt: now, isActive: false, closedReason: "submitted", supportUsed: b.supportUsed, responses: b.responses, scoring: { ...score, availableAt: gradedAt, source: "deterministic-key; productive-human-pending" } } }, { session });
    if (!result.modifiedCount) throw new Error("Already submitted");
    if(admission)await Admission!.updateOne({_id:admission._id,credentialEpoch:baseline!.epoch},{$set:{baselineCompletedAt:now},$push:{audit:{action:"baseline-submitted",at:now,receiptId:receipt.receiptId}}},{session});
    if (longitudinal && stage === "C") await Participant!.updateOne({ participantCode, studyAllocationId: longitudinal.allocation.allocationId }, { $set: { finishedAt: now } }, { session });
    // No item feedback or keys between forms; open responses need independent human scoring.
    return NextResponse.json({ success: true, status: "submitted", manualScoringRequired: true });
    }); } finally { await session.endSession(); }
  } catch (e) { return NextResponse.json({ message: "Assessment unavailable: check approved form, schedule, response contract or prior submission" }, { status: 409 }); }
}
