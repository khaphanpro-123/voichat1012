import { ObjectId } from "mongodb";
import { canonicalTeachingDecisionConfig, readSyntheticTeachingOperatorConfig,
  readTeachingDecisionConfig, taskFromTeacherRule, teachingDecisionsEnabled } from "@/lib/teachingDecisionRules";
import { predictTeachingRecallBeforeResponse, previousCompletedTeachingTask, scheduleTeachingReview } from "@/lib/teachingScheduler";
import { issueTeachingDecisions, completeTeachingDecision, TeachingDecisionConflict } from "@/lib/teachingDecisionFlow";

const owner = "0123456789abcdef01234567";
const wordId = new ObjectId("abcdef0123456789abcdef01");
const now = new Date("2026-12-05T12:00:00.000Z");
const rule = { wordId: String(wordId), senseId: "sense-1", senseText: "sách",
  contextId: "context-1", contextText: "I read a book.", promptVersion: "prompt-v1",
  taskFormat: 1, medium: "text_audio" };
const config = readTeachingDecisionConfig(JSON.stringify({ timingRuleVersion: "timing-v1", algorithm: "dart",
  selectionRuleVersion: "selection-v1",
  presentationRuleVersion: "presentation-v1", items: [rule] }));

describe("teacher-configured Preview teaching decisions", () => {
  it("is Preview-only and rejects malformed or duplicate teacher rules", () => {
    expect(teachingDecisionsEnabled({ VERCEL_ENV: "preview", TEACHING_THREE_DECISIONS_ENABLED: "true" } as any)).toBe(true);
    expect(teachingDecisionsEnabled({ VERCEL_ENV: "production", TEACHING_THREE_DECISIONS_ENABLED: "true" } as any)).toBe(false);
    expect(() => readTeachingDecisionConfig(JSON.stringify({ ...config, items: [rule, rule] }))).toThrow();
    expect(() => readTeachingDecisionConfig(JSON.stringify({ ...config, items: [{ ...rule, medium: "video" }] }))).toThrow();
    expect(() => readTeachingDecisionConfig(JSON.stringify({ ...config, items: [{ ...rule, taskFormat: 4 }] }))).toThrow();
    expect(() => readTeachingDecisionConfig(JSON.stringify({ ...config, algorithm: "client-choice" }))).toThrow();
    expect(taskFromTeacherRule("book", config.items[0]).type).toBe(1);
    expect(() => taskFromTeacherRule("book", { ...config.items[0], contextText: "No target here." })).toThrow();
  });

  it("canonicalizes only allowlisted fields and restricts operator config to synthetic QA", () => {
    const withExtra = readTeachingDecisionConfig(JSON.stringify({ ...config, secret: "not-returned",
      items: [{ ...rule, privateToken: "not-returned" }] }));
    expect(JSON.stringify(canonicalTeachingDecisionConfig(withExtra))).not.toContain("not-returned");
    const synthetic = { ...config, timingRuleVersion: "synthetic-qa-timing-1",
      selectionRuleVersion: "synthetic-qa-selection-1", presentationRuleVersion: "synthetic-qa-presentation-1",
      items: [{ ...rule, senseId: "synthetic-qa-a", contextId: "synthetic-qa-context-a",
        promptVersion: "synthetic-qa-prompt-a" }] };
    expect(readSyntheticTeachingOperatorConfig(JSON.stringify(synthetic))).toEqual(synthetic);
    expect(() => readSyntheticTeachingOperatorConfig(JSON.stringify({ ...synthetic,
      items: [...synthetic.items, { ...synthetic.items[0], wordId: "111111111111111111111111" },
        { ...synthetic.items[0], wordId: "222222222222222222222222" }] }))).toThrow();
  });

  it("predicts before the current response using the previous completed format", () => {
    const prior = { level: "beginner", timesReviewed: 1, timesCorrect: 1,
      lastTeachingRetrievalType: 3 as const, lastReviewedAt: new Date(now.getTime() - 86400000) };
    const prediction = predictTeachingRecallBeforeResponse(prior, "dart", now)!;
    expect(prediction.previousCompletedTaskFormat).toBe(3);
    expect(prediction.predictedRecall).toBeGreaterThan(0);
    expect(prediction.predictedRecall).toBeLessThan(1);
    expect(predictTeachingRecallBeforeResponse(prior, "hlr", now)!.halfLifeDays).not.toBe(prediction.halfLifeDays);
    expect(previousCompletedTeachingTask({ timesReviewed: 0 })).toBeNull();
    expect(() => previousCompletedTeachingTask({ timesReviewed: 1 })).toThrow();
    // The next schedule is calculated only after rating and uses the task just completed.
    expect(scheduleTeachingReview(prior, "dart", 4, now, 1).halfLife)
      .not.toBe(scheduleTeachingReview(prior, "dart", 4, now, 3).halfLife);
  });

  it("issues a receipt with separate schedule, content, format, medium and versions", async () => {
    const inserted = jest.fn(async (_receipt: unknown) => ({}));
    const word = { _id: wordId, userId: owner, word: "book", level: "beginner",
      timesReviewed: 1, timesCorrect: 1, lastTeachingRetrievalType: 3,
      lastReviewedAt: new Date(now.getTime() - 86400000), nextReviewDate: now };
    const find = jest.fn((_query: unknown) => ({ toArray: async () => [word,
      { ...word, _id: new ObjectId(), word: "unconfigured" }] }));
    const db: any = { collection: (name: string) => name === "vocabulary" ? { find } : { insertOne: inserted } };
    const decision = await issueTeachingDecisions(db, owner, "dart", config, now);
    expect(decision.words).toHaveLength(1);
    expect(inserted).toHaveBeenCalledTimes(1);
    expect(find.mock.calls[0][0]).toMatchObject({ userId: owner,
      _id: { $in: [wordId] }, isLearned: { $ne: true } });
    expect(decision.words[0]).toMatchObject({ id: String(wordId), medium: "text_audio",
      teachingAlgorithm: "dart",
      task: { type: 1 }, selectedContent: { senseId: "sense-1", contextId: "context-1", promptVersion: "prompt-v1" },
      ruleVersions: { timing: "timing-v1", selection: "selection-v1", presentation: "presentation-v1" } });
    const receipt = inserted.mock.calls[0][0] as any;
    expect(receipt).toMatchObject({ userId: owner, scheduleTime: now, taskFormat: 1,
      selectedMedium: "text_audio", previousCompletedTaskFormat: 3, status: "issued",
      prediction: { previousCompletedTaskFormat: 3 } });
    expect(receipt.response).toBeUndefined();
    expect(receipt.expiresAt.getTime() - receipt.issuedAt.getTime()).toBe(20 * 60000);
  });

  it("issues one receipt despite multiple due configured words", async () => {
    const anotherId = new ObjectId();
    const secondRule = { ...rule, wordId: String(anotherId), senseId: "sense-2" };
    const twoRules = readTeachingDecisionConfig(JSON.stringify({ ...config, items: [rule, secondRule] }));
    const inserted = jest.fn(async (_receipt: unknown) => ({}));
    const find = jest.fn(() => ({ toArray: async () => [
      { _id: wordId, userId: owner, word: "book", timesReviewed: 0 },
      { _id: anotherId, userId: owner, word: "book", timesReviewed: 0 },
    ] }));
    const db: any = { collection: (name: string) => name === "vocabulary" ? { find } : { insertOne: inserted } };
    const first = await issueTeachingDecisions(db, owner, "dart", twoRules, now);
    expect(first.words).toHaveLength(1);
    expect(first.words[0].id).toBe(String(wordId));
    expect(inserted).toHaveBeenCalledTimes(1);
  });

  it("does not issue a card when an existing word conflicts with the teacher timing rule", async () => {
    const inserted = jest.fn();
    const find = jest.fn(() => ({ toArray: async () => [
      { _id: wordId, userId: owner, word: "book", timesReviewed: 0, teachingAlgorithm: "hlr" },
    ] }));
    const db: any = { collection: (name: string) => name === "vocabulary" ? { find } : { insertOne: inserted } };
    const decision = await issueTeachingDecisions(db, owner, config.algorithm, config, now);
    expect(decision.words).toEqual([]);
    expect(decision.diagnostics).toEqual([{ wordId: String(wordId), code: "TIMING_RULE_CONFLICT" }]);
    expect(inserted).not.toHaveBeenCalled();
  });

  it("reports a legacy word with missing prior format and serves an unrelated fresh configured word", async () => {
    const freshId = new ObjectId();
    const freshRule = { ...rule, wordId: String(freshId), taskFormat: 0 };
    const twoRules = readTeachingDecisionConfig(JSON.stringify({ ...config, items: [rule, freshRule] }));
    const inserted = jest.fn(async (_receipt: unknown) => ({}));
    const find = jest.fn(() => ({ toArray: async () => [
      { _id: wordId, userId: owner, word: "book", timesReviewed: 2 },
      { _id: freshId, userId: owner, word: "book", timesReviewed: 0 },
    ] }));
    const db: any = { collection: (name: string) => name === "vocabulary" ? { find } : { insertOne: inserted } };
    const decision = await issueTeachingDecisions(db, owner, "dart", twoRules, now);
    expect(decision.words).toHaveLength(1);
    expect(decision.words[0].id).toBe(String(freshId));
    expect(decision.diagnostics).toEqual([{ wordId: String(wordId), code: "MISSING_PRIOR_TASK_HISTORY" }]);
    expect(inserted).toHaveBeenCalledTimes(1);
  });

  it("consumes the issued receipt and updates the word in one transaction", async () => {
    const receiptId = new ObjectId();
    const receipt = { _id: receiptId, userId: owner, vocabularyId: wordId,
      status: "issued", algorithm: "dart", reviewCount: 1, taskFormat: 1, selectedMedium: "text_audio",
      ruleVersions: { timing: "timing-v1", selection: "selection-v1", presentation: "presentation-v1" },
      selectedContent: { wordId: String(wordId), senseId: "sense-1", senseText: "sách",
        contextId: "context-1", contextText: "I read a book.", promptVersion: "prompt-v1" } };
    const word = { _id: wordId, userId: owner, word: "book", level: "beginner",
      timesReviewed: 1, timesCorrect: 1, teachingAlgorithm: "dart" };
    const receiptUpdate = jest.fn(async (_filter: unknown, _update: any, _options: unknown) => ({ matchedCount: 1 }));
    const vocabularyUpdate = jest.fn(async (_filter: unknown, _update: any, _options: unknown) => ({ matchedCount: 1 }));
    const receipts = { findOne: jest.fn(async () => receipt), updateOne: receiptUpdate };
    const vocabulary = { findOne: jest.fn(async () => word), updateOne: vocabularyUpdate };
    const db: any = { collection: (name: string) => name === "teaching_exposures" ? receipts : vocabulary };
    const session = { withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()), endSession: jest.fn(async () => {}) };
    const client: any = { startSession: () => session };
    const result = await completeTeachingDecision(client, db, owner, String(wordId), String(receiptId), "dart", 4, true, config, now);
    expect(result).toMatchObject({ success: true, receiptId: String(receiptId), retrievalType: 1 });
    expect(vocabularyUpdate.mock.calls[0][1].$set).toMatchObject({ timesReviewed: 2, lastTeachingRetrievalType: 1 });
    expect(receiptUpdate.mock.calls[0][1].$set.response).toEqual({ kind: "self_rating", quality: 4,
      audioPlayedReportedByClient: true, mediumReportedByClient: "text_audio" });
    expect(Object.keys(receiptUpdate.mock.calls[0][1].$set).sort()).toEqual(["answeredAt", "response", "status"]);
    expect(receiptUpdate.mock.calls[0][1].$unset).toBeUndefined();
    expect(vocabularyUpdate.mock.calls[0][2]).toEqual({ session });
    expect(receiptUpdate.mock.calls[0][2]).toEqual({ session });
    expect(session.endSession).toHaveBeenCalled();
  });

  it("rejects a missing or reused receipt before changing vocabulary", async () => {
    const vocabulary = { findOne: jest.fn(), updateOne: jest.fn() };
    const db: any = { collection: (name: string) => name === "teaching_exposures"
      ? { findOne: jest.fn(async () => null) } : vocabulary };
    const session = { withTransaction: async (fn: () => Promise<void>) => fn(), endSession: jest.fn(async () => {}) };
    await expect(completeTeachingDecision({ startSession: () => session } as any, db, owner,
      String(wordId), String(new ObjectId()), "dart", 4, false, config, now)).rejects.toBeInstanceOf(TeachingDecisionConflict);
    expect(vocabulary.updateOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalled();
  });

  it("rejects a receipt if the scheduled time changed after issuance", async () => {
    const receipt = { _id: new ObjectId(), userId: owner, vocabularyId: wordId,
      status: "issued", algorithm: "dart", reviewCount: 1, taskFormat: 1,
      selectedMedium: "text_audio", scheduleTime: new Date(now.getTime() - 86400000),
      ruleVersions: { timing: "timing-v1", selection: "selection-v1", presentation: "presentation-v1" },
      selectedContent: { wordId: String(wordId), senseId: "sense-1", senseText: "sách",
        contextId: "context-1", contextText: "I read a book.", promptVersion: "prompt-v1" } };
    const vocabulary = { findOne: jest.fn(async () => ({ _id: wordId, userId: owner,
      timesReviewed: 1, nextReviewDate: now })), updateOne: jest.fn() };
    const db: any = { collection: (name: string) => name === "teaching_exposures"
      ? { findOne: jest.fn(async () => receipt) } : vocabulary };
    const session = { withTransaction: async (fn: () => Promise<void>) => fn(), endSession: jest.fn(async () => {}) };
    await expect(completeTeachingDecision({ startSession: () => session } as any, db, owner,
      String(wordId), String(receipt._id), "dart", 4, false, config, now)).rejects.toBeInstanceOf(TeachingDecisionConflict);
    expect(vocabulary.updateOne).not.toHaveBeenCalled();
  });

  it("rejects a removed or changed active teacher rule before updating the word", async () => {
    const receipt = { _id: new ObjectId(), userId: owner, vocabularyId: wordId,
      status: "issued", algorithm: "dart", reviewCount: 0, taskFormat: 1,
      selectedMedium: "text_audio", ruleVersions: { timing: "timing-v1", selection: "selection-v1", presentation: "presentation-v1" },
      selectedContent: { wordId: String(wordId), senseId: "sense-1", senseText: "sách",
        contextId: "context-1", contextText: "I read a book.", promptVersion: "prompt-v1" } };
    const vocabulary = { findOne: jest.fn(), updateOne: jest.fn() };
    const db: any = { collection: (name: string) => name === "teaching_exposures"
      ? { findOne: jest.fn(async () => receipt) } : vocabulary };
    const session = { withTransaction: async (fn: () => Promise<void>) => fn(), endSession: jest.fn(async () => {}) };
    const client: any = { startSession: () => session };
    for (const changed of [
      { ...config, items: [] },
      { ...config, timingRuleVersion: "timing-v2" },
      { ...config, algorithm: "hlr" as const },
      { ...config, selectionRuleVersion: "selection-v2" },
      { ...config, items: [{ ...config.items[0], senseText: "changed" }] },
    ]) {
      await expect(completeTeachingDecision(client, db, owner, String(wordId), String(receipt._id),
        "dart", 4, false, changed, now)).rejects.toBeInstanceOf(TeachingDecisionConflict);
    }
    expect(vocabulary.findOne).not.toHaveBeenCalled();
    expect(vocabulary.updateOne).not.toHaveBeenCalled();
  });
});
