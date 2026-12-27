import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { AGE_GROUP_IDS } from "@/lib/acis";
import { getResearchWordsForAge, getResearchWordById as getWordById } from "@/lib/researchVocabulary";
import { materialHash, MATERIAL_VERSION, STUDY_ID, validateTasks } from "@/lib/materialApproval";
import { materialReviewModel, reviewScope } from "@/lib/materialApprovalStore";
import { draftPracticeTasks } from "@/lib/agePracticeDrafts";

async function teacher(req: NextRequest) {
  if (process.env.DART_RESEARCH_ENABLED !== "true" || !process.env.NEXTAUTH_SECRET) return null;
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  return token?.sub && ["teacher", "admin"].includes(String(token.role)) ? token : null;
}
export async function GET(req: NextRequest) {
  if (!await teacher(req)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const ageGroup = req.nextUrl.searchParams.get("ageGroup") ?? "";
  if (!AGE_GROUP_IDS.includes(ageGroup as any)) return NextResponse.json({ message: "Invalid age group" }, { status: 400 });
  const Model = await materialReviewModel();
  const reviews = await Model.find(reviewScope(ageGroup)).lean();
  return NextResponse.json({ words: getResearchWordsForAge(ageGroup).map(word => ({ word, contentHash: materialHash(word), draftTasks:draftPracticeTasks(word),
    review: reviews.find((r: any) => r.itemId === word.id) ?? null })) });
}
export async function POST(req: NextRequest) {
  const actor = await teacher(req);
  if (!actor) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  if (req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({ message: "Invalid origin" }, { status: 403 });
  try {
    const body = await req.json();
    const word = getWordById(body.itemId);
    if (!word || ("ageGroup" in word && word.ageGroup!==body.ageGroup) || !AGE_GROUP_IDS.includes(body.ageGroup) || !["approved", "rejected", "revoked"].includes(body.status) ||
        body.contentHash !== materialHash(word) || !Number.isInteger(body.revision) || body.revision < 0) throw new Error("Invalid or stale review");
    if (body.status === "approved") validateTasks(body.tasks, body.allowedTypes);
    const Model = await materialReviewModel();
    const scope = { ...reviewScope(body.ageGroup), itemId: word.id };
    const audit = { actor: actor.sub, at: new Date(), status: body.status, contentHash: body.contentHash, tasks: body.tasks ?? [], allowedTypes: body.allowedTypes ?? [] };
    const values = { ...scope, materialVersion: MATERIAL_VERSION, studyId: STUDY_ID, contentHash: body.contentHash,
      status: body.status, tasks: body.tasks ?? [], allowedTypes: body.allowedTypes ?? [], reviewedBy: actor.sub,
      reviewedAt: audit.at, note: String(body.note ?? "").slice(0, 2000) };
    if (body.revision === 0) {
      await Model.create({ ...values, revision: 1, audit: [audit] });
    } else {
      const result = await Model.updateOne({ ...scope, revision: body.revision }, { $set: values, $inc: { revision: 1 }, $push: { audit } });
      if (!result.modifiedCount) return NextResponse.json({ message: "Review changed; reload" }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ message: (e as any)?.code === 11000 ? "Review changed; reload" : "Invalid review or unavailable storage" }, { status: (e as any)?.code === 11000 ? 409 : 400 });
  }
}
