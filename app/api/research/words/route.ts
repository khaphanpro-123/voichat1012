// app/api/research/words/route.ts
// Serve the active target word list for the DART-RCT study.
//
// Auth: Bearer participant token OR admin cookie.
// The word list itself is not sensitive, but we gate it behind auth to prevent
// bots from scraping the exact item set before the study begins.
//
// Query params:
//   ?band=B1|B2   — filter by CEFR band
//   ?ids=w_001,w_002,...  — fetch specific IDs (comma-separated)

import { NextRequest, NextResponse } from "next/server";
import { getResearchWordsForAge, publicResearchWord, type ResearchVocabularyEntry } from "@/lib/researchVocabulary";
import { verifyRequest } from "@/lib/participantAuth";
import { getAuthUser } from "@/lib/auth";
import { getResearchModels } from "@/lib/researchDbModels";
import { reviewsForAge } from "@/lib/materialApprovalStore";
import { isApproved } from "@/lib/materialApproval";
import { studyWordResponse } from "@/lib/studyPractice";
import { requireStudyCredentialEnvironment } from "@/lib/studyStore";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json(
    { success: false, message: "Unauthorized — participant token or admin session required" },
    { status: 401 }
  );
}

export async function GET(req: NextRequest) {
  // Auth: participant token or admin JWT
  const participant = verifyRequest(req.headers.get("authorization"));
  const adminUser = !participant ? await getAuthUser(req) : null;
  const isAdmin = adminUser && (adminUser as any).role === "admin";

  if (!participant && !isAdmin) return unauthorized();
  try { requireStudyCredentialEnvironment(req.headers.get("authorization")); } catch { return NextResponse.json({ message: "Study disabled" }, { status: 404 }); }

  const { searchParams } = new URL(req.url);
  const bandFilter = searchParams.get("band") as "B1" | "B2" | null;
  const idsParam = searchParams.get("ids");

  let words:ResearchVocabularyEntry[] = [];
  // Participant exposure is age-scoped and review-gated even before scheduling.
  if (participant) {
    const { Participant } = await getResearchModels();
    const person = await Participant.findOne({ participantCode: participant }).lean();
    if ((person as any)?.studyAllocationId) return studyWordResponse(req, person);
    const age = (person as any)?.ageGroup;
    if (!age || (person as any)?.dropoutAt) return NextResponse.json({ message: "Material review required" }, { status: 409 });
    const reviews = await reviewsForAge(age);
    words = getResearchWordsForAge(age).filter(w => isApproved(w, reviews.find(r => r.itemId === w.id), age));
  } else {
    const age=searchParams.get("ageGroup");
    if(!age)return NextResponse.json({message:"Age group required"},{status:400});
    words=getResearchWordsForAge(age);
  }

  if (idsParam) {
    const ids = new Set(idsParam.split(",").map((s) => s.trim()));
    words = words.filter((w) => ids.has(w.id));
  } else if (bandFilter === "B1" || bandFilter === "B2") {
    words = words.filter((w) => w.cefrBand === bandFilter);
  }

  return NextResponse.json({
    success: true,
    count: words.length,
    words: words.map(publicResearchWord),
  });
}
