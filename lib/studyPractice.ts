import { NextRequest, NextResponse } from "next/server";
import { randomUUID, createHash } from "crypto";
import { lockStudyContext, lockStudyMaterials, studyDependencies, studyTransaction } from "./studyAllocation";
import { commonTaskType, selectCommonStudyItem, studyFeatureVector, studyTiming, STUDY_FEATURE_NAMES } from "./studyProtocol";
import { issueResearchDecisionReceipt, verifyResearchDecisionReceipt } from "./researchDecisionReceipt";
import { hashPrompt } from "./researchVersion";
import { hashStudyProtocol } from "./studyProtocolHash";

function practiceOpen(allocation: any, now: Date) {
  if (allocation.practiceCompletedAt || now < new Date(allocation.practiceOpensAt) || now >= new Date(allocation.practiceClosesAt)) throw new Error("Practice outside frozen window");
}
function orderedHistory(logs: any[]) {
  const sorted = [...logs].sort((a, b) => new Date(a.completedAt ?? a.createdAt).getTime() - new Date(b.completedAt ?? b.createdAt).getTime());
  for (let i = 0; i < sorted.length; i++) {
    if (!Number.isFinite(new Date(sorted[i].completedAt ?? sorted[i].createdAt).getTime()) || (i > 0 && new Date(sorted[i].completedAt ?? sorted[i].createdAt).getTime() === new Date(sorted[i - 1].completedAt ?? sorted[i - 1].createdAt).getTime() && sorted[i].vocabularyId === sorted[i - 1].vocabularyId)) throw new Error("Ambiguous completed history");
  }
  return sorted;
}
export async function issueStudyPractice(req: NextRequest, person: any, body: any) {
  try { const m = await studyDependencies(); return await studyTransaction(m, async session => {
    const now = new Date(), c = await lockStudyContext(person, req.headers.get("authorization"), session);
    if (!c) throw new Error("No study"); practiceOpen(c.allocation, now);
    if (body.action === "display") {
      const receiptId = verifyResearchDecisionReceipt(body.decisionReceipt); if (!receiptId) throw new Error("Invalid receipt");
      const r = await m.ResearchDecisionReceipt.findOne({ receiptId, participantCode: person.participantCode, studyAllocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash, isActive: true, expiresAt: { $gt: now } }).session(session).lean();
      if (!r) throw new Error("Unavailable");
      await m.ResearchDecisionReceipt.updateOne({ _id: r._id, isActive: true, displayedAt: { $exists: false } }, { $set: { displayedAt: now } }, { session });
      return NextResponse.json({ success: true, status: "displayed" });
    }
    const { words, reviews } = await lockStudyMaterials(c.manifest, session);
    await m.ResearchDecisionReceipt.updateMany({ participantCode: person.participantCode, studyAllocationId: c.allocation.allocationId, isActive: true, expiresAt: { $lte: now } }, { $set: { isActive: false } }, { session });
    if (await m.ResearchDecisionReceipt.findOne({ participantCode: person.participantCode, studyAllocationId: c.allocation.allocationId, isActive: true }).session(session).lean()) throw new Error("A task is still active");
    if (await m.PracticeResponse.findOne({ allocationId: c.allocation.allocationId, status: "pending" }).session(session).lean()) throw new Error("Human practice rating required before next task");
    const logs = orderedHistory(await m.ReviewLog.find({ userId: person.participantCode, studyAllocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash, createdAt: { $lt: now } }).session(session).lean());
    if (logs.some(r => new Date(r.gradedAt ?? r.createdAt) >= now || new Date(r.completedAt ?? r.createdAt) >= now)) throw new Error("History unavailable at snapshot");
    const states: any[] = await m.ResearchTimingState.find({ participantCode: person.participantCode, condition: person.condition }).session(session).lean() as any[];
    const candidates = words.map(word => { const state = states.find(s => s.vocabularyId === word.id); return { itemId: word.id, completed: logs.filter(r => r.vocabularyId === word.id).length,
      due: !state || new Date(state.nextReviewDate) <= now }; });
    const selected = selectCommonStudyItem(candidates);
    if (!selected) return NextResponse.json({ success: false, code: "study_wait", message: "No approved item is due" }, { status: 409 });
    const word = words.find(w => w.id === selected)!, review = reviews.find(r => r.itemId === selected)!;
    const history = logs.filter(r => r.vocabularyId === selected), type = commonTaskType(c.manifest, history.length);
    const task = review.tasks.find((t: any) => t.type === type); if (!task) throw new Error("Common task has no approval");
    const features = studyFeatureVector(history), prev = history[history.length - 1];
    const timing = studyTiming(c.manifest, person.condition, features, prev?.retrievalType);
    const delta = prev ? (now.getTime() - new Date(prev.completedAt ?? prev.createdAt).getTime()) / 86400000 : 0;
    const receipt = issueResearchDecisionReceipt();
    const expiresAt = new Date(Math.min(receipt.expiresAt.getTime(), new Date(c.allocation.practiceClosesAt).getTime()));
    await m.ResearchDecisionReceipt.create([{ receiptId: receipt.receiptId, participantCode: person.participantCode,
      vocabularyId: word.id, word: word.word, condition: person.condition, retrievalType: type,
      studyAllocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash,
      taskPolicyVersion: "matched-common-cycle@1", heuristicRetrievalType: type, explorationEpsilon: 0, explorationSelected: false,
      featureVector: features, featureNames: STUDY_FEATURE_NAMES, featureSnapshotAt: now,
      ...(prev ? { dPrev: prev.retrievalType, predictedRecall: Math.pow(2, -delta / timing.halfLife) } : {}), predictionDeltaDays: delta,
      schedulerVersion: "matched-study-timing@1", weightsVersion: c.allocation.protocolHash,
      taskPromptHash: hashPrompt(task.prompt), expectedAnswer: task.expectedAnswer,
      materialApproval: { id: String(review._id), revision: review.revision, ageGroup: word.ageGroup, materialVersion: word.materialVersion, contentHash: review.contentHash },
      issuedAt: now, expiresAt, isActive: true }], { session });
    await m.DecisionLog.create([{ decisionId: randomUUID(), participantCode: person.participantCode, decisionType: "WHAT", decisionAt: now, snapshotCutoff: now,
      itemId: word.id, senseId: word.senseId, policyName: "matched-common-what-how", policyVersion: c.allocation.protocolHash,
      proposedAction: { itemId: word.id, type, candidates }, finalAction: { itemId: word.id, type }, candidateSnapshot: candidates,
      materialVersion: word.materialVersion, reason: "Common least-completed due selection and same count-based task cycle in both arms; no model probability in WHAT/HOW." }], { session });
    return NextResponse.json({ success: true, study: true, vocabularyId: word.id, word: word.word, senseId: word.senseId,
      materialVersion: word.materialVersion, receiptId: receipt.receiptId, decisionReceipt: receipt.token, expiresAt,
      task: { type, prompt: task.prompt, ...(task.options ? { options: task.options } : {}) } });
  }); } catch { return NextResponse.json({ message: "Study task unavailable: check authority, frozen window, pending task/rating and approvals" }, { status: 409 }); }
}

async function commitCompletedPractice(m: any, session: any, person: any, c: any, receipt: any, response: any, recall: 0 | 1, gradedAt: Date, source: string) {
  const history = orderedHistory(await m.ReviewLog.find({ userId: person.participantCode, vocabularyId: receipt.vocabularyId, studyAllocationId: c.allocation.allocationId, createdAt: { $lt: gradedAt } }).session(session).lean());
  const features = studyFeatureVector([...history, { recall }]);
  // Explicit common cold-start interval after the first scored exposure.
  const next = studyTiming(c.manifest, person.condition, features, history.length ? receipt.retrievalType : undefined);
  const [log] = await m.ReviewLog.create([{ userId: person.participantCode, vocabularyId: receipt.vocabularyId, word: receipt.word,
    condition: person.condition, studyAllocationId: c.allocation.allocationId, protocolHash: c.allocation.protocolHash,
    receiptId: receipt.receiptId,
    retrievalType: receipt.retrievalType, taskPolicyVersion: receipt.taskPolicyVersion, explorationEpsilon: 0, explorationSelected: false,
    featureVector: receipt.featureVector, featureNames: receipt.featureNames, featureSnapshotAt: receipt.featureSnapshotAt, dPrev: receipt.dPrev,
    deltaDays: receipt.predictionDeltaDays, serverDeltaDays: receipt.predictionDeltaDays, recall,
    scheduledAt: receipt.featureSnapshotAt, servedAt: receipt.displayedAt, completedAt: response.submittedAt, gradedAt,
    weightsVersion: c.allocation.protocolHash, schedulerVersion: "matched-study-timing@1", taskPromptHash: receipt.taskPromptHash,
    clientEventId: response.clientEventId, scoringSource: source,
    sessionId: response.sessionId, quality: response.quality, responseTimeMs: response.responseTimeMs, elapsedMs: response.elapsedMs,
  }], { session });
  await m.ResearchTimingState.updateOne({ participantCode: person.participantCode, vocabularyId: receipt.vocabularyId, condition: person.condition },
    { $set: { stateVersion: "matched-study@1", interval: next.intervalDays, halfLife: next.halfLife, predictedRecall: next.predictedRecall,
      lastRetrievalType: receipt.retrievalType, nextReviewDate: new Date(new Date(response.submittedAt).getTime() + next.intervalDays * 86400000), lastReceiptId: receipt.receiptId }, $inc: { revision: 1 } }, { upsert: true, session });
  return log;
}

export async function studyWordResponse(req: NextRequest, person: any, itemId?: string) {
  try { const m = await studyDependencies(); return await studyTransaction(m, async session => {
    const c = await lockStudyContext(person, req.headers.get("authorization"), session); if (!c) throw new Error("No study");
    practiceOpen(c.allocation, new Date()); const { words } = await lockStudyMaterials(c.manifest, session);
    // Word content is instructional exposure: release only within practice,
    // never in the baseline or posttest phase, and never accept old epochs.
    const safe = words.map(w => ({ id: w.id, word: w.word, senseId: w.senseId, materialVersion: w.materialVersion,
      definition: w.definition, viDefinition: w.viDefinition, sentences: w.sentences, partOfSpeech: w.partOfSpeech, cefrBand: w.cefrBand }));
    if (itemId) { const word = safe.find(w => w.id === itemId); return NextResponse.json(word ? { success: true, word } : { message: "Unknown study word" }, { status: word ? 200 : 404 }); }
    return NextResponse.json({ success: true, count: safe.length, words: safe });
  }); } catch { return NextResponse.json({ message: "Study material unavailable" }, { status: 403 }); }
}
export async function submitStudyPractice(req: NextRequest, person: any, body: any) {
  try { const m = await studyDependencies(); return await studyTransaction(m, async session => {
    const now = new Date(), c = await lockStudyContext(person, req.headers.get("authorization"), session); if (!c) throw new Error("No study");
    // Retry is scoped to the authenticated learner and allocation, never another learner's event ID.
    const prior = await m.PracticeResponse.findOne({ clientEventId: body.clientEventId }).session(session).lean() as any;
    if (prior) { if (prior.participantCode !== person.participantCode || prior.allocationId !== c.allocation.allocationId) throw new Error("Foreign event"); return NextResponse.json({ success: true, deduplicated: true, status: prior.status === "pending" ? "manual_pending" : "completed" }); }
    practiceOpen(c.allocation, now);
    if (typeof body.clientEventId !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(body.clientEventId) || typeof body.answerText !== "string" || body.answerText.length > 4000) throw new Error("Invalid response contract");
    if ((body.sessionId !== undefined && (typeof body.sessionId !== "string" || !body.sessionId || body.sessionId.length > 100)) ||
      (body.quality !== undefined && (!Number.isInteger(body.quality) || body.quality < 0 || body.quality > 5)) ||
      [body.elapsedMs, body.responseTimeMs].some(x => x !== undefined && (typeof x !== "number" || !Number.isFinite(x) || x < 0))) throw new Error("Invalid client-reported telemetry");
    const id = verifyResearchDecisionReceipt(body.decisionReceipt); if (!id) throw new Error("Receipt invalid");
    const receipt = await m.ResearchDecisionReceipt.findOne({ receiptId: id, participantCode: person.participantCode, studyAllocationId: c.allocation.allocationId,
      protocolHash: c.allocation.protocolHash, isActive: true, expiresAt: { $gt: now } }).select("+expectedAnswer").session(session).lean() as any;
    if (!receipt || !receipt.displayedAt || new Date(receipt.displayedAt) < new Date(receipt.issuedAt) || new Date(receipt.displayedAt) > now || hashPrompt(body.taskPrompt) !== receipt.taskPromptHash) throw new Error("Unshown or changed task");
    await lockStudyMaterials(c.manifest, session);
    const pending = receipt.retrievalType >= 2;
    if (pending && process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES !== "true") throw new Error("Productive response storage not authorized");
    const result = await m.ResearchDecisionReceipt.updateOne({ _id: receipt._id, isActive: true }, { $set: { isActive: false, consumedAt: now, consumedByClientEventId: body.clientEventId } }, { session });
    if (!result.modifiedCount) throw new Error("Receipt consumed");
    const normalise = (s: string) => s.normalize("NFKC").trim().toLowerCase();
    const recall = normalise(body.answerText) === normalise(receipt.expectedAnswer) ? 1 : 0;
    const [response] = await m.PracticeResponse.create([{ responseId: randomUUID(), allocationId: c.allocation.allocationId, participantCode: person.participantCode,
      receiptId: id, clientEventId: body.clientEventId, protocolHash: c.allocation.protocolHash, status: pending ? "pending" : "graded",
      vocabularyId: receipt.vocabularyId, retrievalType: receipt.retrievalType,
      ...(body.sessionId !== undefined ? { sessionId: body.sessionId } : {}), ...(body.quality !== undefined ? { quality: body.quality } : {}),
      ...(body.elapsedMs !== undefined ? { elapsedMs: body.elapsedMs } : {}), ...(body.responseTimeMs !== undefined ? { responseTimeMs: body.responseTimeMs } : {}),
      ...(pending ? { answerText: body.answerText } : { answerHash: createHash("sha256").update(body.answerText).digest("hex"), recall, gradedAt: now }), submittedAt: now }], { session });
    if (!pending) await commitCompletedPractice(m, session, person, c, receipt, response, recall, now, "exact-reviewed-key@1");
    return NextResponse.json({ success: true, status: pending ? "manual_pending" : "completed", manualScoringRequired: pending });
  }); } catch { return NextResponse.json({ message: "Study response unavailable, unauthorized or stale" }, { status: 409 }); }
}
export async function scoreStudyPractice(body: any, actor: string, m: any) {
  if (![0, 1].includes(body.recall) || !body.rubricVersion || !body.evidenceRef) throw new Error("Explicit human rating and rubric provenance required");
  return studyTransaction(m, async session => {
    const now = new Date(), a = await m.Allocation.findOne({ allocationId: body.allocationId, allocatedBy: actor, status: "claimed" }).session(session).lean() as any;
    if (!a || a.practiceCompletedAt) throw new Error("Study closed");
    const protocol = await m.Protocol.findOne({ protocolHash: a.protocolHash, status: "approved" }).session(session).lean() as any;
    const admission = await m.Admission.findOne({ admissionId: a.admissionId, status: "claimed" }).session(session).lean();
    if (!protocol || !admission) throw new Error("Study revoked");
    if (hashStudyProtocol(protocol.manifest) !== a.protocolHash) throw new Error("Frozen protocol changed");
    if (body.rubricVersion !== protocol.manifest.commonHow.humanRubricVersion || typeof body.evidenceRef !== "string" || body.evidenceRef.trim().length < 3) throw new Error("Human rubric differs from frozen protocol");
    const response = await m.PracticeResponse.findOne({ responseId: body.responseId, allocationId: a.allocationId, status: "pending" }).session(session).lean() as any;
    const person = await m.Participant.findOne({ participantCode: a.participantCode, dropoutAt: { $exists: false } }).session(session).lean();
    if (!response || !person) throw new Error("Rating unavailable");
    await lockStudyMaterials(protocol.manifest, session);
    if (!(await m.Allocation.updateOne({ _id: a._id, revision: a.revision, status: "claimed" }, { $inc: { useChecks: 1 } }, { session })).matchedCount ||
      !(await m.Participant.updateOne({ participantCode: a.participantCode, studyAllocationId: a.allocationId, dropoutAt: { $exists: false } }, { $inc: { assessmentUseChecks: 1 } }, { session })).matchedCount ||
      !(await m.Protocol.updateOne({ _id: protocol._id, status: "approved" }, { $inc: { useChecks: 1 } }, { session })).matchedCount ||
      !(await m.Admission.updateOne({ _id: admission._id, status: "claimed" }, { $inc: { useChecks: 1 } }, { session })).matchedCount) throw new Error("Authority changed");
    const receipt = await m.ResearchDecisionReceipt.findOne({ receiptId: response.receiptId, participantCode: a.participantCode, studyAllocationId: a.allocationId }).session(session).lean();
    if (!receipt || receipt.retrievalType < 2) throw new Error("Invalid human rating target");
    const updated = await m.PracticeResponse.updateOne({ _id: response._id, status: "pending" }, { $set: { status: "graded", recall: body.recall, gradedAt: now, gradedBy: actor, rubricVersion: body.rubricVersion, evidenceRef: body.evidenceRef } }, { session });
    if (!updated.modifiedCount) throw new Error("Already rated");
    await commitCompletedPractice(m, session, person, { allocation: a, manifest: protocol.manifest }, receipt, response, body.recall, now, `human:${body.rubricVersion}`);
    return { success: true, status: "graded", source: "human" };
  });
}
