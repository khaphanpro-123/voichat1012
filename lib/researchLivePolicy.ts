// lib/researchLivePolicy.ts
// ACIS/RPTS live-policy glue for /api/research/schedule.
//
// The paper's framework has three decisions: WHEN (which the existing
// sm2/hlr/dart arms already own via nextReviewDate), WHAT (ACIS — which
// approved word-sense to serve next) and HOW (RPTS — receptive vs
// productive target). This module wires WHAT+HOW into the receipt
// protocol WITHOUT changing the WHEN state machines:
//
//   - WHAT: acisDecide() picks among ALL due candidates server-side. The
//     client's vocabularyId becomes a hint only — the server may redirect
//     to a different due word. Every candidate score is persisted to
//     DecisionLog for audit (bản thảo §5.2).
//   - HOW: rptsDecide() picks target "R"|"P" per age-group policy; the
//     result constrains decideTaskType via session.allowedTypes
//     (R → retrievalTypes {0,1}, P → {2,3}).
//
// Gated by env RESEARCH_ACIS_RPTS="true" AND participant.ageGroup present.
// When disabled, schedule behaves exactly as before (client-chosen word,
// unconstrained task type).
//
// predictedRecall proxy: for hlr/dart arms we read ResearchTimingState
// .predictedRecall; for sm2 (and missing states) we use the participant's
// mean recall on that word, defaulting to 0.5 for unseen words. This is a
// documented approximation — the timing-state p̂ is the authoritative
// signal once enough history exists.

import { acisDecide, type AcisCandidate, type AcisDecision, type AgeGroupId } from "./acis";
import { rptsDecide, type RptsDecision } from "./rpts";
import type { RetrievalType } from "./retrievalTasks/types";
import { getResearchWordsForAge, getResearchWordById as getWordById, type ResearchVocabularyEntry as WordEntry } from "./researchVocabulary";
import { isApproved, MATERIAL_VERSION } from "./materialApproval";
import { reviewsForAge } from "./materialApprovalStore";

export interface LivePolicyModels {
  ReviewLog: any;
  ResearchSm2State: any;
  ResearchTimingState: any;
  DecisionLog: any;
}

export interface LivePolicyResult {
  /** null → ACIS said "wait" (no eligible candidate); caller returns 409. */
  word: WordEntry | null;
  acis: AcisDecision | null;
  rpts: RptsDecision | null;
  /** retrievalTypes the HOW constraint allows for this item. */
  allowedTypes?: RetrievalType[];
}

const RECEPTIVE_TYPES: RetrievalType[] = [0, 1];
const PRODUCTIVE_TYPES: RetrievalType[] = [2, 3];

function startOfTodayUTC(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Snapshot all state needed for ACIS+RPTS BEFORE the decision point `now`.
 * Everything here reads only rows with createdAt/nextReviewDate already
 * committed — no future information leaks into the decision.
 */
export async function runLiveWhatHowPolicy(opts: {
  models: LivePolicyModels;
  participantCode: string;
  condition: "sm2" | "hlr" | "dart";
  ageGroup: AgeGroupId;
  now?: Date;
}): Promise<LivePolicyResult> {
  const { models, participantCode, condition, ageGroup } = opts;
  const now = opts.now ?? new Date();
  const reviews = await reviewsForAge(ageGroup);
  const words = getResearchWordsForAge(ageGroup).filter(w => isApproved(w, reviews.find(r => r.itemId === w.id), ageGroup));

  // ---- Bulk state ---------------------------------------------------------
  const [sm2States, timingStates, wordStats, todayStats] = await Promise.all([
    condition === "sm2"
      ? models.ResearchSm2State.find({ participantCode }).lean()
      : Promise.resolve([]),
    condition !== "sm2"
      ? models.ResearchTimingState.find({ participantCode, condition }).lean()
      : Promise.resolve([]),
    // Per-word review aggregates (completedAttempts + mean recall).
    models.ReviewLog.aggregate([
      { $match: { userId: participantCode, condition } },
      {
        $group: {
          _id: "$vocabularyId",
          n: { $sum: 1 },
          recalls: { $sum: "$recall" },
          // retrievalType histogram for RPTS R/P accounting
          rCount: { $sum: { $cond: [{ $in: ["$retrievalType", RECEPTIVE_TYPES] }, 1, 0] } },
          pCount: { $sum: { $cond: [{ $in: ["$retrievalType", PRODUCTIVE_TYPES] }, 1, 0] } },
        },
      },
    ]),
    // Exposures today (ACIS recency penalty) — includes incomplete attempts
    // is approximated by completed reviews only; receipts aren't exposures.
    models.ReviewLog.aggregate([
      {
        $match: {
          userId: participantCode,
          condition,
          createdAt: { $gte: startOfTodayUTC(now) },
        },
      },
      { $group: { _id: "$vocabularyId", n: { $sum: 1 } } },
    ]),
  ]);

  const sm2ByWord = new Map<string, any>((sm2States as any[]).map((s) => [s.vocabularyId, s]));
  const timingByWord = new Map<string, any>((timingStates as any[]).map((s) => [s.vocabularyId, s]));
  const statsByWord = new Map<string, any>((wordStats as any[]).map((s) => [s._id, s]));
  const todayByWord = new Map<string, number>((todayStats as any[]).map((s) => [s._id, s.n]));

  // RPTS needs per-word retrieval-type sequences — fetch last 10 reviews per
  // word only for candidates that survive ACIS eligibility (cheap second pass).
  const candidates: AcisCandidate[] = words.map((w) => {
    const stats = statsByWord.get(w.id);
    const completedAttempts = stats?.n ?? 0;
    const meanRecall = completedAttempts > 0 ? (stats.recalls ?? 0) / completedAttempts : 0.5;

    // predictedRecall: authoritative p̂ from timing state when present.
    let predictedRecall = meanRecall;
    let due = true;
    if (condition === "sm2") {
      const s = sm2ByWord.get(w.id);
      if (s) {
        due = new Date(s.nextReviewDate) <= now;
        // SM-2 has no p̂ — easeFactor/interval proxy mapped to [0,1].
        predictedRecall = Math.min(0.95, Math.max(0.05, (s.easeFactor ?? 2.5) / 3.5));
      }
    } else {
      const s = timingByWord.get(w.id);
      if (s) {
        due = new Date(s.nextReviewDate) <= now;
        if (typeof s.predictedRecall === "number") predictedRecall = s.predictedRecall;
      }
    }

    return {
      itemId: w.id,
      senseId: w.senseId,
      materialVersion: w.materialVersion,
      programPriority: 0.5, // curriculum draft has no validated CEFR ordering
      approved: true,
      predictedRecall,
      due,
      completedAttempts,
      exposuresToday: todayByWord.get(w.id) ?? 0,
      isNew: completedAttempts === 0,
    } satisfies AcisCandidate;
  });

  const acis = acisDecide({
    decisionAt: now.toISOString(),
    candidates,
    // coverageShare: fraction of the program not yet covered — approximated
    // by 1 - (completedAttempts / maxAttemptsSeen). Uniform prior keeps the
    // term informative without a separate coverage ledger.
    coverageShare: (c) =>
      c.completedAttempts === 0 ? 1 : Math.max(0, 1 - c.completedAttempts / 20),
  });

  if (acis.action !== "select" || !acis.selected) {
    return { word: null, acis, rpts: null };
  }

  const word = getWordById(acis.selected.itemId);
  if (!word || word.pilotStatus === "removed") {
    // ACIS picked a word that isn't servable — treat as wait rather than
    // silently serving an unapproved item.
    return { word: null, acis, rpts: null };
  }

  // ---- RPTS (HOW) on the selected item ------------------------------------
  const stats = statsByWord.get(word.id);
  const completedReceptive = stats?.rCount ?? 0;
  const completedProductive = stats?.pCount ?? 0;

  // consecutiveProductive: walk the word's recent reviews newest→oldest.
  const recent = await models.ReviewLog.find({
    userId: participantCode,
    vocabularyId: word.id,
    condition,
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .select({ retrievalType: 1 })
    .lean();
  let consecutiveProductive = 0;
  for (const r of recent as any[]) {
    const t = r.retrievalType as RetrievalType;
    if (PRODUCTIVE_TYPES.includes(t)) consecutiveProductive++;
    else break;
  }

  const predictedRecall = candidates.find((c) => c.itemId === word.id)?.predictedRecall ?? 0.5;

  const rpts = rptsDecide({
    decisionAt: now.toISOString(),
    ageGroup,
    productiveApprovedForItem: reviews.find(r => r.itemId === word.id)!.allowedTypes.some(t => PRODUCTIVE_TYPES.includes(t as RetrievalType)),
    state: {
      predictedRecall,
      completedReceptive,
      consecutiveProductive,
    },
  });

  return {
    word,
    acis,
    rpts,
    allowedTypes: (rpts.target === "P" ? PRODUCTIVE_TYPES : RECEPTIVE_TYPES).filter(t => reviews.find(r => r.itemId === word.id)!.allowedTypes.includes(t)),
  };
}

/**
 * Persist WHAT + HOW decisions to DecisionLog. Called by the schedule route
 * after a successful receipt issue — audit trail per bản thảo §5.2/§5.3.
 * candidateSnapshot is capped to keep documents small.
 */
export async function logLivePolicyDecisions(opts: {
  models: LivePolicyModels;
  participantCode: string;
  result: LivePolicyResult;
  vocabularyId: string;
}): Promise<void> {
  const { models, participantCode, result, vocabularyId } = opts;
  const now = new Date();
  const docs: any[] = [];

  if (result.acis) {
    docs.push({
      decisionId: `what_${participantCode}_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
      participantCode,
      decisionType: "WHAT",
      itemId: result.acis.selected?.itemId ?? vocabularyId,
      senseId: result.acis.selected?.senseId,
      decisionAt: now,
      snapshotCutoff: now,
      policyName: "acis",
      policyVersion: result.acis.policyVersion,
      weightsVersion: result.acis.weightsVersion,
      proposedAction: result.acis as unknown as Record<string, unknown>,
      candidateSnapshot: (result.acis.candidateScores ?? []).slice(0, 100).map((s) => ({
        itemId: s.itemId,
        senseId: s.itemId,
        score: s.total,
      })),
      finalAction: result.acis.selected
        ? { action: "select", itemId: result.acis.selected.itemId }
        : { action: "wait" },
      materialVersion: result.acis.selected?.materialVersion,
      reason: result.acis.reason,
    });
  }

  if (result.rpts) {
    docs.push({
      decisionId: `how_${participantCode}_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
      participantCode,
      decisionType: "HOW",
      itemId: vocabularyId,
      decisionAt: now,
      snapshotCutoff: now,
      policyName: "rpts",
      policyVersion: result.rpts.policyVersion,
      proposedAction: result.rpts as unknown as Record<string, unknown>,
      finalAction: { target: result.rpts.target },
      reason: result.rpts.reason,
    });
  }

  if (docs.length) await models.DecisionLog.insertMany(docs);
}
