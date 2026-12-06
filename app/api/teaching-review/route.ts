import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/authOptions";
import getClientPromise, { getAppDbName } from "@/lib/mongodb";
import { buildTeachingTask, isTeachingAlgorithm, scheduleTeachingReview,
  type TeachingAlgorithm, type TeachingWordState } from "@/lib/teachingScheduler";
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";
import { readTeachingDecisionConfig, teachingDecisionsEnabled } from "@/lib/teachingDecisionRules";
import { completeTeachingDecision, issueTeachingDecisions, TeachingDecisionConflict } from "@/lib/teachingDecisionFlow";

const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

interface TeachingVocabularyRecord extends TeachingWordState {
  _id: ObjectId;
  userId: string;
  teachingAlgorithm?: TeachingAlgorithm;
  isLearned?: boolean;
  timesIncorrect?: number;
  created_at?: Date;
}

async function ownerId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: unknown } | undefined)?.id;
  return typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id) ? id : null;
}

export async function GET(req: NextRequest) {
  try {
    const userId = await ownerId();
    if (!userId) return bad("Please sign in", 401);
    if (!(await hasActivePreviewAccount(userId))) return bad("Account no longer active", 401);
    const params = req.nextUrl.searchParams;
    const limitText = params.get("limit") ?? "20";
    if (!/^\d+$/.test(limitText) || Number(limitText) < 1 || Number(limitText) > 50) return bad("Invalid limit");
    const threeDecisions = teachingDecisionsEnabled();
    const selectedAlgorithm = params.get("algorithm") ?? "sm2";
    if (threeDecisions && !isTeachingAlgorithm(selectedAlgorithm)) return bad("Invalid teaching algorithm");
    let config;
    if (threeDecisions) {
      try { config = readTeachingDecisionConfig(process.env.TEACHING_DECISION_RULES_JSON); }
      catch { return bad("Teacher decision rules are not configured", 503); }
    }
    const client = await getClientPromise();
    if (threeDecisions && config) {
      const decision = await issueTeachingDecisions(client.db(getAppDbName()), userId, config.algorithm, config);
      if (!decision.words.length && decision.diagnostics.length) {
        return NextResponse.json({ success: false, message: "Configured words need review before serving",
          diagnostics: decision.diagnostics }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
      }
      return NextResponse.json({ success: true, ...decision, mode: "preview-three-decisions-test-only" },
        { headers: { "Cache-Control": "private, no-store" } });
    }
    const collection = client.db(getAppDbName()).collection<TeachingVocabularyRecord>("vocabulary");
    const now = new Date();
    const words = await collection.find({ userId, isLearned: { $ne: true }, $or: [
      { nextReviewDate: { $lte: now } },
      { nextReviewDate: { $exists: false } },
    ] }).sort({ nextReviewDate: 1, created_at: 1 }).limit(Number(limitText)).toArray();
    return NextResponse.json({ success: true, words: words.map((word) => ({
      id: word._id.toString(), word: word.word, meaning: word.meaning ?? "",
      example: word.example ?? "", level: word.level ?? "intermediate",
      timesReviewed: word.timesReviewed ?? 0,
      teachingAlgorithm: isTeachingAlgorithm(word.teachingAlgorithm) ? word.teachingAlgorithm : null,
      task: buildTeachingTask(word),
    })) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return bad("Unable to load teaching review", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await ownerId();
    if (!userId) return bad("Please sign in", 401);
    if (!(await hasActivePreviewAccount(userId))) return bad("Account no longer active", 401);
    let body: unknown;
    try { body = await req.json(); } catch { return bad("Invalid JSON"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Invalid request");
    const { vocabularyId, quality, algorithm, receiptId, audioPlayed } = body as Record<string, unknown>;
    if (typeof vocabularyId !== "string" || !/^[a-fA-F0-9]{24}$/.test(vocabularyId)) return bad("Invalid vocabularyId");
    if (typeof quality !== "number" || !Number.isInteger(quality) || quality < 0 || quality > 5) return bad("Invalid quality");
    if (!isTeachingAlgorithm(algorithm)) return bad("Invalid teaching algorithm");
    if (teachingDecisionsEnabled()) {
      if (typeof receiptId !== "string" || !/^[a-fA-F0-9]{24}$/.test(receiptId)) return bad("A valid decision receipt is required");
      if (audioPlayed !== undefined && typeof audioPlayed !== "boolean") return bad("Invalid audio report");
      let config;
      try { config = readTeachingDecisionConfig(process.env.TEACHING_DECISION_RULES_JSON); }
      catch { return bad("Teacher decision rules are not configured", 503); }
      if (algorithm !== config.algorithm) return bad("Teaching timing rule changed; reload the card", 409);
      const client = await getClientPromise();
      try {
        const result = await completeTeachingDecision(client, client.db(getAppDbName()), userId,
          vocabularyId, receiptId, algorithm, quality, audioPlayed === true, config);
        return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
      } catch (error) {
        return error instanceof TeachingDecisionConflict
          ? bad(error.message, 409) : bad("Unable to save teaching review", 500);
      }
    }
    const client = await getClientPromise();
    const collection = client.db(getAppDbName()).collection<TeachingVocabularyRecord>("vocabulary");
    const key = { _id: new ObjectId(vocabularyId), userId };
    const word = await collection.findOne(key);
    if (!word) return bad("Vocabulary not found", 404);
    if (word.teachingAlgorithm !== undefined && word.teachingAlgorithm !== algorithm) {
      return bad("This word already uses a different teaching algorithm", 409);
    }
    const task = buildTeachingTask(word); // client retrievalType is deliberately ignored
    const schedule = scheduleTeachingReview(word, algorithm, quality, new Date(), task.type);
    const previousCount = word.timesReviewed;
    const result = await collection.updateOne({ ...key,
      timesReviewed: previousCount === undefined ? { $exists: false } : previousCount,
      teachingAlgorithm: word.teachingAlgorithm === undefined ? { $exists: false } : word.teachingAlgorithm,
    }, { $set: {
      easeFactor: schedule.easeFactor, interval: schedule.interval,
      repetitions: schedule.repetitions, nextReviewDate: schedule.nextReviewDate,
      teachingAlgorithm: algorithm, teachingWeightsVersion: schedule.weights,
      teachingHalfLife: schedule.halfLife, lastTeachingRetrievalType: task.type, lastReviewedAt: new Date(),
      timesReviewed: (previousCount ?? 0) + 1,
      timesCorrect: (word.timesCorrect ?? 0) + (quality >= 3 ? 1 : 0),
      timesIncorrect: (word.timesIncorrect ?? 0) + (quality < 3 ? 1 : 0),
    } });
    if (result.matchedCount !== 1) return bad("Review changed; reload and retry", 409);
    return NextResponse.json({ success: true, algorithm, retrievalType: task.type, nextReviewDate: schedule.nextReviewDate,
      intervalDays: schedule.interval, model: schedule.weights ? "fixed teaching prototype" : "SM-2 teaching" },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return bad("Unable to save teaching review", 500);
  }
}
