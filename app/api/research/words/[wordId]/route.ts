// app/api/research/words/[wordId]/route.ts
// Single word detail — used by the session runner to build task inputs.
//
// Auth: participant token OR admin session.

import { NextRequest, NextResponse } from "next/server";
import { getResearchWordById as getWordById, publicResearchWord } from "@/lib/researchVocabulary";
import { verifyRequest } from "@/lib/participantAuth";
import { getAuthUser } from "@/lib/auth";
import { getResearchModels } from "@/lib/researchDbModels";
import { reviewsForAge } from "@/lib/materialApprovalStore";
import { isApproved } from "@/lib/materialApproval";
import { studyWordResponse } from "@/lib/studyPractice";
import { requireStudyCredentialEnvironment } from "@/lib/studyStore";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { wordId: string } }
) {
  const participant = verifyRequest(req.headers.get("authorization"));
  const adminUser = !participant ? await getAuthUser(req) : null;
  const isAdmin = adminUser && (adminUser as any).role === "admin";

  if (!participant && !isAdmin) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  try { requireStudyCredentialEnvironment(req.headers.get("authorization")); } catch { return NextResponse.json({ message: "Study disabled" }, { status: 404 }); }
  const word = getWordById(params.wordId);
  if (!word) {
    return NextResponse.json({ success: false, message: `Word ${params.wordId} not found` }, { status: 404 });
  }

  if (participant) {
    const { Participant } = await getResearchModels();
    const person = await Participant.findOne({ participantCode: participant }).lean();
    if ((person as any)?.studyAllocationId) return studyWordResponse(req, person, params.wordId);
    const age = (person as any)?.ageGroup;
    const reviews = age ? await reviewsForAge(age) : [];
    if (!age || (person as any)?.dropoutAt || !isApproved(word, reviews.find(r => r.itemId === word.id), age)) {
      return NextResponse.json({ message: "Material review required" }, { status: 409 });
    }
  }

  return NextResponse.json({ success: true, word: publicResearchWord(word) });
}
