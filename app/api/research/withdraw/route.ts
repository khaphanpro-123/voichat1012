// app/api/research/withdraw/route.ts
// Participant withdrawal (opt-out) — required by the consent form and IRB.
//
// POST sets dropoutAt + dropoutReason on the Participant row. The schedule
// and review routes already reject participants with dropoutAt set, so a
// withdrawn learner can no longer generate study data. Historical rows are
// retained for the analysis (documented in the consent text); true deletion
// is handled offline by the researcher via research/cleanup_test_data.js.
//
// Auth: "Authorization: Bearer <participantToken>".

import { NextRequest, NextResponse } from "next/server";
import { connectResearchDB } from "@/lib/researchDb";
import { getResearchModels } from "@/lib/researchDbModels";
import { verifyRequest } from "@/lib/participantAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const participantCode = verifyRequest(req.headers.get("authorization"));
  if (!participantCode) {
    return NextResponse.json(
      { success: false, message: "Missing or invalid Authorization: Bearer token" },
      { status: 401 },
    );
  }

  let reason: string | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.reason === "string") reason = body.reason.slice(0, 500);
  } catch {
    /* empty body is fine */
  }

  try {
    await connectResearchDB();
    const { Participant } = await getResearchModels();

    const existing = await Participant.findOne({ participantCode }).lean();
    if ((existing as any)?.studyAllocationId) return NextResponse.json({ message: "Use the scoped longitudinal withdrawal endpoint" }, { status: 409 });
    if (!existing) {
      return NextResponse.json({ success: false, message: "Unknown participant" }, { status: 403 });
    }
    // Idempotent: a second withdraw keeps the ORIGINAL dropoutAt — the
    // withdrawal timestamp is an analysis variable, not a UI detail.
    if ((existing as any).dropoutAt) {
      return NextResponse.json({ success: true, alreadyWithdrawn: true });
    }

    await Participant.updateOne(
      { participantCode, dropoutAt: { $exists: false } },
      { $set: { dropoutAt: new Date(), dropoutReason: reason ?? "participant_request" } },
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("/api/research/withdraw error:", err);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}
