import { ObjectId, type Db, type MongoClient } from "mongodb";
import { isTeachingAlgorithm, predictTeachingRecallBeforeResponse, previousCompletedTeachingTask, scheduleTeachingReview,
  type TeachingAlgorithm } from "@/lib/teachingScheduler";
import { taskFromTeacherRule, type TeachingDecisionConfig } from "@/lib/teachingDecisionRules";

export class TeachingDecisionConflict extends Error {}

// Preview teaching receipts are separate from research ReviewLog and do not
// contain typed learner answers. They are an engineering audit, not study data.
export async function issueTeachingDecisions(db: Db, userId: string, algorithm: TeachingAlgorithm,
  limit: number, config: TeachingDecisionConfig, now = new Date()) {
  const ruleById = new Map(config.items.map((rule) => [rule.wordId.toLowerCase(), rule]));
  const words = await db.collection("vocabulary").find({ userId, _id: { $in: config.items.map((rule) => new ObjectId(rule.wordId)) },
    isLearned: { $ne: true }, $or: [
      { nextReviewDate: { $lte: now } }, { nextReviewDate: { $exists: false } },
    ] }).toArray();
  const byId = new Map(words.map((word) => [String(word._id).toLowerCase(), word]));
  const selected = config.items.map((rule) => byId.get(rule.wordId.toLowerCase())).filter(Boolean).slice(0, limit);
  const exposures = selected.map((word) => {
    const rule = ruleById.get(String(word!._id).toLowerCase())!;
    const chosenAlgorithm = isTeachingAlgorithm(word!.teachingAlgorithm) ? word!.teachingAlgorithm : algorithm;
    const task = taskFromTeacherRule(String(word!.word || ""), rule);
    const prediction = predictTeachingRecallBeforeResponse(word!, chosenAlgorithm, now);
    const receipt = { _id: new ObjectId(), userId, vocabularyId: word!._id, status: "issued",
      issuedAt: now, expiresAt: new Date(now.getTime() + 20 * 60000),
      scheduleTime: word!.nextReviewDate ?? null, reviewCount: word!.timesReviewed ?? 0,
      algorithm: chosenAlgorithm, prediction,
      previousCompletedTaskFormat: previousCompletedTeachingTask(word!),
      selectedContent: { wordId: rule.wordId, senseId: rule.senseId, senseText: rule.senseText,
        contextId: rule.contextId, contextText: rule.contextText, promptVersion: rule.promptVersion },
      taskFormat: task.type, selectedMedium: rule.medium,
      ruleVersions: { selection: config.selectionRuleVersion, presentation: config.presentationRuleVersion },
    };
    return { word: word!, task, receipt };
  });
  if (exposures.length) await db.collection("teaching_exposures").insertMany(exposures.map(({ receipt }) => receipt));
  return exposures.map(({ word, task, receipt }) => ({ id: String(word._id), word: word.word,
    meaning: receipt.selectedContent.senseText, example: receipt.selectedContent.contextText,
    level: word.level ?? "intermediate", timesReviewed: word.timesReviewed ?? 0,
    teachingAlgorithm: isTeachingAlgorithm(word.teachingAlgorithm) ? word.teachingAlgorithm : null,
    task, receiptId: String(receipt._id), medium: receipt.selectedMedium,
    selectedContent: { wordId: receipt.selectedContent.wordId, senseId: receipt.selectedContent.senseId,
      contextId: receipt.selectedContent.contextId, promptVersion: receipt.selectedContent.promptVersion },
    ruleVersions: receipt.ruleVersions }));
}

export async function completeTeachingDecision(client: MongoClient, db: Db, userId: string,
  vocabularyId: string, receiptId: string, algorithm: TeachingAlgorithm, quality: number,
  audioPlayed: boolean, now = new Date()) {
  const session = client.startSession();
  let result: Record<string, unknown> | null = null;
  try {
    await session.withTransaction(async () => {
      const receipts = db.collection("teaching_exposures");
      const receipt = await receipts.findOne({ _id: new ObjectId(receiptId), userId,
        vocabularyId: new ObjectId(vocabularyId), status: "issued", expiresAt: { $gt: now } }, { session });
      if (!receipt || receipt.algorithm !== algorithm || ![0, 1, 2, 3].includes(receipt.taskFormat) ||
          !["text", "text_audio"].includes(receipt.selectedMedium) ||
          (audioPlayed && receipt.selectedMedium !== "text_audio")) throw new TeachingDecisionConflict("Invalid or expired receipt");
      const vocabulary = db.collection("vocabulary");
      const key = { _id: new ObjectId(vocabularyId), userId };
      const word = await vocabulary.findOne(key, { session });
      const currentSchedule = word?.nextReviewDate ? new Date(word.nextReviewDate).getTime() : null;
      const issuedSchedule = receipt.scheduleTime ? new Date(receipt.scheduleTime).getTime() : null;
      if (!word || (word.timesReviewed ?? 0) !== receipt.reviewCount ||
          currentSchedule !== issuedSchedule ||
          (word.teachingAlgorithm !== undefined && word.teachingAlgorithm !== algorithm)) {
        throw new TeachingDecisionConflict("Review changed; reload and retry");
      }
      // This updates the *next* interval using the task completed now. The
      // receipt's prediction was computed at issue time from the previous
      // completed task, before this response existed.
      const schedule = scheduleTeachingReview(word, algorithm, quality, now, receipt.taskFormat);
      const updated = await vocabulary.updateOne({ ...key,
        timesReviewed: word.timesReviewed === undefined ? { $exists: false } : word.timesReviewed,
        nextReviewDate: word.nextReviewDate === undefined ? { $exists: false } : word.nextReviewDate,
        teachingAlgorithm: word.teachingAlgorithm === undefined ? { $exists: false } : word.teachingAlgorithm,
      }, { $set: { easeFactor: schedule.easeFactor, interval: schedule.interval,
        repetitions: schedule.repetitions, nextReviewDate: schedule.nextReviewDate,
        teachingAlgorithm: algorithm, teachingWeightsVersion: schedule.weights,
        teachingHalfLife: schedule.halfLife, lastTeachingRetrievalType: receipt.taskFormat,
        lastReviewedAt: now, timesReviewed: receipt.reviewCount + 1,
        timesCorrect: (word.timesCorrect ?? 0) + (quality >= 3 ? 1 : 0),
        timesIncorrect: (word.timesIncorrect ?? 0) + (quality < 3 ? 1 : 0),
      } }, { session });
      if (updated.matchedCount !== 1) throw new TeachingDecisionConflict("Review changed; reload and retry");
      const consumed = await receipts.updateOne({ _id: receipt._id, userId, status: "issued" },
        { $set: { status: "answered", answeredAt: now,
          response: { kind: "self_rating", quality, audioPlayedReportedByClient: audioPlayed,
            mediumReportedByClient: audioPlayed ? "text_audio" : "text" } } }, { session });
      if (consumed.matchedCount !== 1) throw new TeachingDecisionConflict("Receipt already used");
      result = { success: true, algorithm, retrievalType: receipt.taskFormat,
        nextReviewDate: schedule.nextReviewDate, intervalDays: schedule.interval,
        model: schedule.weights ? "fixed teaching prototype" : "SM-2 teaching" };
    });
    if (!result) throw new Error("Teaching transaction did not commit");
    return result;
  } finally {
    await session.endSession();
  }
}
