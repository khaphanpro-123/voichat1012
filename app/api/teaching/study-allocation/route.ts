import { NextRequest, NextResponse } from "next/server";
import { assessmentTeacher } from "@/lib/assessmentTeacherAuth";
import { studyDependencies, freezeStudyProtocol, allocateStudy, completeStudyPractice, changeStudyAccess, publicStudyAllocation } from "@/lib/studyAllocation";
import { requireLongitudinalIsolation } from "@/lib/studyStore";
import { scoreStudyPractice } from "@/lib/studyPractice";
import { materialReviewModel, reviewScope } from "@/lib/materialApprovalStore";
import { getResearchWordById } from "@/lib/researchVocabulary";
import { hashPrompt } from "@/lib/researchVersion";
export async function GET(req: NextRequest) {
  const actor = await assessmentTeacher(req); if (!actor) return noStoreJson({ message: "Forbidden" }, { status: 403 });
  try { requireLongitudinalIsolation(); const code = req.nextUrl.searchParams.get("participantCode"), hash = req.nextUrl.searchParams.get("protocolHash");
    const m = await studyDependencies();
    if (hash) { const protocol = await m.Protocol.findOne({ protocolHash: hash, approvedBy: actor.sub }).lean(); return noStoreJson({ protocol }); }
    if (!code) throw new Error("One code required");
    const a = await m.Allocation.findOne({ participantCode: code, allocatedBy: actor.sub }).lean() as any;
    const protocol = a ? await m.Protocol.findOne({ protocolHash: a.protocolHash }).lean() : null;
    const pending: any[] = a ? await m.PracticeResponse.find({ allocationId: a.allocationId, status: "pending" }).lean() : [];
    const pendingPractice = [];
    const Material = pending.length ? await materialReviewModel() : null;
    for (const r of pending) {
      const receipt = await m.ResearchDecisionReceipt.findOne({ receiptId: r.receiptId, studyAllocationId: a.allocationId }).lean() as any;
      const review = receipt ? await Material!.findOne({ ...reviewScope(a.ageGroup), itemId: receipt.vocabularyId, revision: receipt.materialApproval?.revision }).lean() as any : null;
      const task = review?.tasks.find((t: any) => t.type === receipt.retrievalType && hashPrompt(t.prompt) === receipt.taskPromptHash);
      const word = receipt ? getResearchWordById(receipt.vocabularyId) : null;
      pendingPractice.push({ responseId: r.responseId, itemId: receipt?.vocabularyId, type: receipt?.retrievalType, taskPromptHash: receipt?.taskPromptHash,
        taskPrompt: task?.prompt ?? null, targetWord: word?.word, targetSense: word?.viDefinition,
        rubricVersion: (protocol as any)?.manifest?.commonHow?.humanRubricVersion, submittedAt: r.submittedAt,
        ...(process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES === "true" ? { answerText: r.answerText } : {}) });
    }
    return noStoreJson({ allocation: a ? publicStudyAllocation(a) : null, protocol, pendingPractice });
  } catch { return noStoreJson({ message: "Isolated study unavailable" }, { status: 409 }); }
}
export async function POST(req: NextRequest) {
  const actor = await assessmentTeacher(req);
  if (!actor?.sub || req.headers.get("origin") !== req.nextUrl.origin) return noStoreJson({ message: "Forbidden" }, { status: 403 });
  try { requireLongitudinalIsolation(); const b = await req.json(), m = await studyDependencies();
    if (b.action === "freeze-protocol") return noStoreJson(await freezeStudyProtocol(b, actor.sub, m));
    if (b.action === "allocate") return noStoreJson(await allocateStudy(b, actor.sub, m));
    if (b.action === "complete-practice") return noStoreJson(await completeStudyPractice(b, actor.sub, m));
    if (b.action === "score-practice") return noStoreJson(await scoreStudyPractice(b, actor.sub, m));
    if (["reissue", "revoke"].includes(b.action)) return noStoreJson(await changeStudyAccess(b, actor.sub, m));
    throw new Error("Invalid action");
  } catch { return noStoreJson({ message: "Study operation blocked: verify immutable protocol, external approvals, linked baseline, ownership, revision and timeline" }, { status: 409 }); }
}

function noStoreJson(body: unknown, init: ResponseInit = {}) { return NextResponse.json(body, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers).entries()), "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" } }); }
