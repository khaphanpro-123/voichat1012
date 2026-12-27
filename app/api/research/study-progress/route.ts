import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/participantAuth";
import { lockStudyContext, studyDependencies, studyTransaction } from "@/lib/studyAllocation";
import { requireLongitudinalIsolation } from "@/lib/studyStore";
import { practiceCoverage } from "@/lib/studyProtocol";
export async function GET(req: NextRequest) {
  try { requireLongitudinalIsolation(); } catch { return noStoreJson({ message: "Not found" }, { status: 404 }); }
  const code = verifyRequest(req.headers.get("authorization")); if (!code) return noStoreJson({ message: "Unauthorized" }, { status: 401 });
  try { const m = await studyDependencies(); return await studyTransaction(m, async session => {
    const person = await m.Participant.findOne({ participantCode: code, dropoutAt: { $exists: false } }).session(session).lean();
    if (!person) throw new Error("Unavailable"); const c = await lockStudyContext(person, req.headers.get("authorization"), session); if (!c) throw new Error("No study");
    const logs = await m.ReviewLog.find({ userId: code, studyAllocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash }).session(session).lean();
    const counts: Record<string, number> = {}; logs.forEach((r: any) => { counts[r.vocabularyId] = (counts[r.vocabularyId] ?? 0) + 1; });
    const tests = await m.Receipt.find({ participantCode: code, studyAllocationId: c.allocation.allocationId, submittedAt: { $exists: true } }).session(session).lean();
    return noStoreJson({ participantCode: code, allocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash,
      ageGroup: c.allocation.ageGroup, baselineReceiptId: c.allocation.baselineReceiptId, practiceOpensAt: c.allocation.practiceOpensAt,
      practiceClosesAt: c.allocation.practiceClosesAt, practiceCompletedAt: c.allocation.practiceCompletedAt,
      requiredPerItem: c.manifest.practice.minimumCompletedPerItem, counts, minimumPracticeReached: practiceCoverage(c.manifest, counts),
      posttests: tests.map((t: any) => ({ stage: t.stage, submittedAt: t.submittedAt })), windows: c.manifest.assessment,
      practicePath: "/api/research/schedule", assessmentPath: "/api/research/assessments", responseStorageEnabled: process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES === "true" });
  }); } catch { return noStoreJson({ message: "Study unavailable or revoked" }, { status: 403 }); }
}

function noStoreJson(body: unknown, init: ResponseInit = {}) { return NextResponse.json(body, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers).entries()), "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" } }); }
