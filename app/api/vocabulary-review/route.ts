import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { connectDB } from "@/lib/db";
import Vocabulary from "@/app/models/Vocabulary";
import { calculateNextReview, shouldPromoteToLearned } from "@/lib/spacedRepetition";
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";

// Ordinary teaching progress only: identity comes from the server session.
// DART/CARTS allocation and research logging are not available on this route.
const bad = (message: string, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

async function ownerId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as any)?.id;
  return typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id) ? id : null;
}

export async function POST(req: NextRequest) {
  try {
    const userId = await ownerId();
    if (!userId) return bad("Please sign in", 401);
    if (!(await hasActivePreviewAccount(userId))) return bad("Account no longer active", 401);
    let body: any;
    try { body = await req.json(); } catch { return bad("Invalid JSON"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Invalid request");
    const { vocabularyId, quality, scheduler } = body;
    if (typeof vocabularyId !== "string" || !/^[a-fA-F0-9]{24}$/.test(vocabularyId)) {
      return bad("A valid vocabularyId is required");
    }
    if (typeof quality !== "number" || !Number.isInteger(quality) || quality < 0 || quality > 5) {
      return bad("Quality must be an integer between 0 and 5");
    }
    if (scheduler !== undefined && scheduler !== "sm2") return bad("Only SM-2 is available for teaching practice");
    await connectDB();
    // Ignore client userId (including legacy anonymous values); never use it
    // for lookup or persistence. A different owner's word is indistinguishable
    // from an absent word.
    const vocabulary = await Vocabulary.findOne({ _id: vocabularyId, userId });
    if (!vocabulary) return bad("Vocabulary not found", 404);
    const nextSRS = calculateNextReview({
      easeFactor: vocabulary.easeFactor, interval: vocabulary.interval,
      repetitions: vocabulary.repetitions, nextReviewDate: vocabulary.nextReviewDate,
    }, quality);
    vocabulary.easeFactor = nextSRS.easeFactor;
    vocabulary.interval = nextSRS.interval;
    vocabulary.repetitions = nextSRS.repetitions;
    vocabulary.nextReviewDate = nextSRS.nextReviewDate;
    vocabulary.scheduler = "sm2";
    vocabulary.timesReviewed = (vocabulary.timesReviewed || 0) + 1;
    vocabulary.lastReviewedAt = new Date();
    if (quality >= 3) vocabulary.timesCorrect = (vocabulary.timesCorrect || 0) + 1;
    else vocabulary.timesIncorrect = (vocabulary.timesIncorrect || 0) + 1;
    vocabulary.isLearned = shouldPromoteToLearned(vocabulary);
    await vocabulary.save();
    return NextResponse.json({
      success: true, vocabulary,
      nextReview: { date: nextSRS.nextReviewDate, interval: nextSRS.interval, isLearned: vocabulary.isLearned },
      message: vocabulary.isLearned ? "Congratulations! You have learned this word!" : `Next review in ${nextSRS.interval} day(s)`,
    });
  } catch {
    return bad("Failed to submit review", 500);
  }
}

export async function GET(req: NextRequest) {
  try {
    const userId = await ownerId();
    if (!userId) return bad("Please sign in", 401);
    if (!(await hasActivePreviewAccount(userId))) return bad("Account no longer active", 401);
    const params = new URL(req.url).searchParams;
    const limitText = params.get("limit") ?? "20";
    const includeText = params.get("includeNew") ?? "false";
    if (!/^\d+$/.test(limitText) || Number(limitText) < 1 || Number(limitText) > 100) return bad("Limit must be between 1 and 100");
    if (!["true", "false"].includes(includeText)) return bad("includeNew must be true or false");
    const query: any = { userId, isLearned: false };
    if (includeText === "true") {
      query.$or = [{ nextReviewDate: { $lte: new Date() } }, { timesReviewed: 0 }];
    } else query.nextReviewDate = { $lte: new Date() };
    await connectDB();
    const due = await Vocabulary.find(query)
      .sort({ timesReviewed: 1, nextReviewDate: 1, timesCorrect: 1 })
      .limit(Number(limitText)).lean();
    const vocabularies = due.map((vocab: any) => {
      const daysSinceLastReview = vocab.lastReviewedAt
        ? Math.floor((Date.now() - new Date(vocab.lastReviewedAt).getTime()) / 86400000) : 999;
      const successRate = vocab.timesReviewed > 0 ? vocab.timesCorrect / vocab.timesReviewed : 0;
      return { ...vocab, priority: daysSinceLastReview * (1 - successRate) * 100, successRate, daysSinceLastReview };
    }).sort((a: any, b: any) => b.priority - a.priority);
    return NextResponse.json({
      success: true, vocabularies, count: vocabularies.length,
      message: vocabularies.length ? `${vocabularies.length} words ready for review` : "No words due for review",
    });
  } catch {
    return bad("Failed to get due vocabularies", 500);
  }
}
