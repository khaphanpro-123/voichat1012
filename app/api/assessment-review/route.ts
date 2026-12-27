import { NextRequest, NextResponse } from "next/server";
import { assessmentTeacher } from "@/lib/assessmentTeacherAuth";
import { getAgeAssessment, hashAssessmentForm, type AssessmentAgeGroup, type AssessmentStage } from "@/lib/ageAssessments";
import { assessmentModels } from "@/lib/assessmentStore";
import { validateAssessmentPlan } from "@/lib/assessmentPolicy";
import { getResearchModels } from "@/lib/researchDbModels";
import { requireAssessmentCurriculum } from "@/lib/assessmentCurriculum";
import { getResearchWordsForAge } from "@/lib/researchVocabulary";
import { admissionModel } from "@/lib/admissionStore";
import { reviewsForAge } from "@/lib/materialApprovalStore";
import { isApproved } from "@/lib/materialApproval";
const ages = ["g7_9", "g11_12", "g15_16", "g18_19"];
export async function GET(req: NextRequest) {
  if (!await assessmentTeacher(req)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const age = req.nextUrl.searchParams.get("ageGroup") ?? "";
  if (!ages.includes(age)) return NextResponse.json({ message: "Invalid group" }, { status: 400 });
  const { Approval, Plan } = await assessmentModels();
  const forms = await Promise.all((["A", "B", "C"] as const).map(async stage => {
    const form = getAgeAssessment(age as AssessmentAgeGroup, stage);
    return { form, formHash: hashAssessmentForm(form), approval: await Approval.findOne({ formId: form.formId }).lean() };
  }));
  const code = req.nextUrl.searchParams.get("participantCode");
  const plan = code ? await Plan.findOne({ participantCode: code, ageGroup: age }).lean() : null;
  const materialReviews = await reviewsForAge(age);
  const materials = getResearchWordsForAge(age).flatMap(word => {
    const r = materialReviews.find(x => x.itemId === word.id);
    return isApproved(word, r, age) ? [{ itemId: word.id, word: word.word, definition: word.definition, senseId:word.senseId, targetId:word.targetId, viDefinition:word.viDefinition, revision: r.revision }] : [];
  });
  return NextResponse.json({ forms, plan, materials });
}
export async function POST(req: NextRequest) {
  const actor = await assessmentTeacher(req);
  if (!actor || req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  try {
    const b = await req.json();
    if (!Number.isInteger(b.revision) || b.revision < 0 || !ages.includes(b.ageGroup)) throw new Error("Invalid revision/group");
    const { Approval, Plan } = await assessmentModels();
    let Model, key, values;
    if (b.action === "form") {
      if (!["A", "B", "C"].includes(b.stage) || !["approved", "rejected", "revoked"].includes(b.status)) throw new Error("Invalid form review");
      const f = getAgeAssessment(b.ageGroup, b.stage as AssessmentStage);
      if (b.formHash !== hashAssessmentForm(f) || (b.status === "approved" && b.confirmWholeForm !== true)) throw new Error("Whole-form confirmation/hash required");
      Model = Approval; key = { formId: f.formId };
      values = { ...key, formHash: b.formHash, status: b.status, reviewedBy: actor.sub, reviewedAt: new Date(), note: String(b.note ?? "").slice(0,2000) };
    } else if (b.action === "plan") {
      const { Participant } = await getResearchModels();
      let person = await Participant.findOne({ participantCode: b.participantCode }).lean() as any;
      if(!person){const Admission=await admissionModel();const a=await Admission.findOne({participantCode:b.participantCode,status:{$in:["invited","claimed"]}}).lean() as any;person=a?{ageGroup:a.ageGroup}:null;}
      if (!person || (person as any).dropoutAt || (person as any).ageGroup !== b.ageGroup) throw new Error("Participant/group mismatch");
      for (const date of [b.baselineClosesAt, b.trainingCompletedAt].filter(Boolean)) {
        if (typeof date !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(date)) throw new Error("Explicit timezone required");
      }
      const previous = await Plan.findOne({ participantCode: b.participantCode }).lean() as any;
      if (b.confirmCurriculum !== true || !Array.isArray(b.curriculumLinks)) throw new Error("Teacher sense attestation required");
      const curriculumLinks = b.curriculumLinks.map((x: any) => ({ targetId: x.targetId, materialItemId: x.materialItemId,
        materialSenseId:x.materialSenseId,
        materialRevision: x.materialRevision, confirmedSense: x.confirmedSense, senseConfirmedBy: actor.sub!, senseConfirmedAt: new Date() }));
      await requireAssessmentCurriculum(getAgeAssessment(b.ageGroup, "A"), curriculumLinks);
      values = { participantCode: b.participantCode, ageGroup: b.ageGroup, baselineClosesAt: b.baselineClosesAt,
        trainingCompletedAt: b.trainingCompletedAt || null, immediateWindowHours: b.immediateWindowHours,
        curriculumLinks,
        delayedAfterHours: b.delayedAfterHours, delayedWindowHours: b.delayedWindowHours,
        approvedBy: previous?.approvedBy ?? actor.sub!, approvedAt: previous?.approvedAt ?? new Date(),
        revisedBy: actor.sub!, revisedAt: new Date(), milestoneSource: "teacher-attested", note: String(b.note ?? "").slice(0,2000) };
      validateAssessmentPlan({ ...values, revision: b.revision + 1 });
      if (!values.note.trim() || (values.trainingCompletedAt && new Date(values.trainingCompletedAt) > new Date())) throw new Error("Milestone source note and past completion required");
      Model = Plan; key = { participantCode: b.participantCode };
    } else throw new Error("Unknown action");
    const audit = { ...values, revision: b.revision + 1 };
    if (b.revision === 0) await Model.create({ ...values, revision: 1, audit: [audit] });
    else {
      const result = await Model.updateOne({ ...key, revision: b.revision }, { $set: values, $inc: { revision: 1 }, $push: { audit } });
      if (!result.modifiedCount) return NextResponse.json({ message: "Changed; reload revision" }, { status: 409 });
    }
    return NextResponse.json({ success: true, revision: b.revision + 1 });
  } catch (e) { return NextResponse.json({ message: "Invalid, stale or unavailable assessment review" }, { status: (e as any)?.code === 11000 ? 409 : 400 }); }
}
