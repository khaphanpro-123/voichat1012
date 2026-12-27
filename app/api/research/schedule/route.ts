import { NextRequest, NextResponse } from "next/server";
import { connectResearchDB } from "@/lib/researchDb";
import { getResearchModels } from "@/lib/researchDbModels";
import { verifyRequest } from "@/lib/participantAuth";
import { getResearchWordById as getWordById } from "@/lib/researchVocabulary";
import { buildFeatureVector } from "@/lib/dart";
import { decideTaskType, RETRIEVAL_POLICY_VERSION, type SchedulerName } from "@/lib/retrievalTasks/session";
import { getVersionStamp, hashPrompt } from "@/lib/researchVersion";
import { issueResearchDecisionReceipt } from "@/lib/researchDecisionReceipt";
import { sanitiseForClient } from "@/lib/experimentBlinding";
import {
  runLiveWhatHowPolicy,
  logLivePolicyDecisions,
} from "@/lib/researchLivePolicy";
import type { AgeGroupId } from "@/lib/acis";
import type { RetrievalType } from "@/lib/retrievalTasks/types";
import { isApproved, materialHash, MATERIAL_VERSION } from "@/lib/materialApproval";
import { reviewsForAge } from "@/lib/materialApprovalStore";
import { DEFAULT_DART_WEIGHTS, halfLife, predictRecall } from "@/lib/dart";
import { getDartWeights } from "@/lib/dartWeights";
import { issueStudyPractice } from "@/lib/studyPractice";
import { requireStudyCredentialEnvironment } from "@/lib/studyStore";

export const dynamic = "force-dynamic";

const CEFR_NUMBER: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };

function badRequest(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

/**
 * Issue exactly one server-authoritative task decision. The client supplies
 * only a word-bank identifier: participant identity and arm always come from
 * the signed token and Participant record, never from request JSON.
 */
export async function POST(req: NextRequest) {
  const participantCode = verifyRequest(req.headers.get("authorization"));
  if (!participantCode) return badRequest("Missing or invalid Authorization: Bearer token", 401);
  try { requireStudyCredentialEnvironment(req.headers.get("authorization")); } catch { return badRequest("Study disabled", 404); }

  let body: { vocabularyId?: unknown };
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  if (!body || typeof body.vocabularyId !== "string") return badRequest("vocabularyId required");

  try {
    await connectResearchDB();
    const {
      Participant,
      ReviewLog,
      ResearchDecisionReceipt,
      ResearchSm2State,
      ResearchTimingState,
      DecisionLog,
    } = await getResearchModels();
    const participant = await Participant.findOne({ participantCode }).lean();
    if (!participant) return badRequest("Unknown participant", 403);
    if ((participant as any).dropoutAt) return badRequest("Participant has withdrawn", 403);
    if ((participant as any).studyAllocationId) return issueStudyPractice(req, participant, body);

    const condition = (participant as any).condition as SchedulerName;
    if (!["sm2", "hlr", "dart"].includes(condition)) {
      console.error(`[research/schedule] invalid stored condition for ${participantCode}`);
      return badRequest("Participant scheduling is unavailable", 403);
    }

    // ---- ACIS/RPTS live policy (WHAT + HOW) --------------------------------
    // Enabled only when RESEARCH_ACIS_RPTS=true AND the participant has an
    // ageGroup (RPTS needs it for Q^ok). When off, the client's vocabularyId
    // is honoured exactly as before.
    const policyEnabled =
      process.env.RESEARCH_ACIS_RPTS === "true" &&
      typeof (participant as any).ageGroup === "string";

    let word: ReturnType<typeof getWordById>;
    let allowedTypes: RetrievalType[] | undefined;
    let policyResult: Awaited<ReturnType<typeof runLiveWhatHowPolicy>> | null = null;

    if (policyEnabled) {
      policyResult = await runLiveWhatHowPolicy({
        models: { ReviewLog, ResearchSm2State, ResearchTimingState, DecisionLog },
        participantCode,
        condition,
        ageGroup: (participant as any).ageGroup as AgeGroupId,
      });
      if (!policyResult.word) {
        // ACIS "wait": no due approved candidate — end the session cleanly.
        return NextResponse.json(
          { success: false, code: "acis_wait", message: "No study items are due right now" },
          { status: 409 },
        );
      }
      word = policyResult.word;
      allowedTypes = policyResult.allowedTypes;
    } else {
      word = getWordById(body.vocabularyId);
      if (!word || word.pilotStatus === "removed") {
        return badRequest("Unknown or inactive study word", 404);
      }
    }
    if (!word) return badRequest("No study word available", 409);
    if(word.cefrBand==="unclassified") return badRequest("Age-specific timing/task feature policy requires review; no CEFR is inferred from age",409);

    const ageGroup = (participant as any).ageGroup;
    if (!ageGroup) return badRequest("Verified age group required for material review", 409);
    const approvals = await reviewsForAge(ageGroup);
    const approval = approvals.find(r => r.itemId === word!.id);
    if (!isApproved(word, approval, ageGroup)) return badRequest("Teacher approval required for this material and age group", 409);
    allowedTypes = (allowedTypes ?? [0, 1, 2, 3]).filter(t => approval.allowedTypes.includes(t));
    if (!allowedTypes.length) return badRequest("No approved task target is available", 409);

    const now = new Date();
    // A receipt is a lease on a task, not an unbounded token mint. Close only
    // expired leases here; a live task must be submitted or expire before the
    // same participant can receive another decision for this word.
    await ResearchDecisionReceipt.updateMany(
      { participantCode, vocabularyId: word.id, isActive: true, expiresAt: { $lte: now } },
      { $set: { isActive: false } },
    );
    const activeReceipt = await ResearchDecisionReceipt.findOne({
      participantCode,
      vocabularyId: word.id,
      isActive: true,
      expiresAt: { $gt: now },
    }).lean();
    if (activeReceipt) {
      return NextResponse.json(
        { success: false, code: "active_task", message: "A study task for this word is still awaiting submission" },
        { status: 409 },
      );
    }

    // Every live arm must respect a server-persisted due date. SM-2 has a
    // dedicated state machine; HLR/DART share a separate timing-state schema.
    if (condition === "sm2") {
      const sm2State = await ResearchSm2State.findOne({ participantCode, vocabularyId: word.id }).lean();
      if (sm2State && new Date((sm2State as any).nextReviewDate) > now) {
        return NextResponse.json(
          { success: false, code: "not_due", message: "This study word is not due yet" },
          { status: 409 },
        );
      }
    } else {
      const timingState = await ResearchTimingState.findOne({
        participantCode,
        vocabularyId: word.id,
        condition,
      }).lean();
      if (timingState && new Date((timingState as any).nextReviewDate) > now) {
        return NextResponse.json(
          { success: false, code: "not_due", message: "This study word is not due yet" },
          { status: 409 },
        );
      }
    }

    const featureSnapshotAt = new Date();
    const history = await ReviewLog.find({
      userId: participantCode,
      vocabularyId: word.id,
      condition,
      createdAt: { $lt: featureSnapshotAt },
    }).sort({ createdAt: -1 }).select({ recall: 1, retrievalType: 1, createdAt: 1 }).lean();
    if (history.some((row: any) => !Number.isFinite(new Date(row.createdAt).getTime())) ||
        history.some((row: any, index: number) => index > 0 && new Date(row.createdAt).getTime() === new Date((history[index - 1] as any).createdAt).getTime())) {
      return badRequest("Ambiguous completed history; audit required before prediction", 409);
    }
    const reviewed = history.length;
    const accuracy = reviewed ? history.filter((row: any) => row.recall === 1).length / reviewed : 0.5;
    const featureVector = buildFeatureVector({
      cefr: CEFR_NUMBER[word.cefrBand] ?? 2,
      wordFrequency: 1000,
      userAverageAccuracy: accuracy,
      timesReviewed: reviewed,
    });
    const taskDecision = decideTaskType(
      {
        word: word.word,
        vocabularyId: word.id,
        cefrOfWord: word.cefrBand,
        timesReviewed: reviewed,
        userAvgAccuracy: accuracy,
      },
      {
        participantCefr: (participant as any).cefrLevel,
        scheduler: condition,
        // ε exploration belongs only to the DART arm; it is logged by the
        // receipt decision and is never controllable by the client.
        epsilonExplore: condition === "dart",
        // RPTS HOW-constraint (only set when RESEARCH_ACIS_RPTS is on).
        allowedTypes,
      },
    );

    // Serve exactly the prompt/options/answer reviewed by the teacher; no runtime AI generation.
    const approvedTask = approval.tasks.find(t => t.type === taskDecision.retrievalType)!;
    if (!approvedTask) return badRequest("Selected task has no teacher approval", 409);
    const task = { ...approvedTask };
    if (task.type !== taskDecision.retrievalType) {
      throw new Error("RETRIEVAL_TASK_TYPE_MISMATCH");
    }
    const version = getVersionStamp();
    const receipt = issueResearchDecisionReceipt();
    const issuedAt = new Date();
    const predictionDeltaDays = history.length ? (featureSnapshotAt.getTime() - new Date((history[0] as any).createdAt).getTime()) / 86400000 : 0;
    const predictionWeights = getDartWeights();
    const predictionHalfLife = halfLife(predictionWeights.theta, condition === "hlr" ? 0 : predictionWeights.alpha, featureVector, history.length ? (history[0] as any).retrievalType : 0);
    await ResearchDecisionReceipt.create({
      receiptId: receipt.receiptId,
      participantCode,
      vocabularyId: word.id,
      word: word.word,
      condition,
      retrievalType: taskDecision.retrievalType,
      taskPolicyVersion: RETRIEVAL_POLICY_VERSION,
      heuristicRetrievalType: taskDecision.heuristicRetrievalType,
      explorationEpsilon: taskDecision.epsilon,
      explorationDraw: taskDecision.epsilonDraw,
      explorationSelected: taskDecision.explorationSelected,
      explorationEligibleTypes: taskDecision.explorationEligibleTypes,
      explorationSelectionDraw: taskDecision.explorationSelectionDraw,
      featureVector,
      featureSnapshotAt,
      predictedRecall: history.length ? predictRecall(predictionHalfLife, predictionDeltaDays) : undefined,
      predictionDeltaDays,
      featureNames: DEFAULT_DART_WEIGHTS.featureNames,
      dPrev: history.length ? (history[0] as any).retrievalType : undefined,
      materialApproval: { id: String(approval._id), revision: approval.revision, ageGroup, materialVersion: MATERIAL_VERSION, contentHash: materialHash(word) },
      schedulerVersion: version.schedulerVersion,
      weightsVersion: version.weightsVersion,
      taskPromptHash: hashPrompt(task.prompt),
      expectedAnswer: task.expectedAnswer,
      issuedAt,
      expiresAt: receipt.expiresAt,
      isActive: true,
    });

    // Audit trail for the WHAT/HOW decisions (bản thảo §5.2/§5.3). Written
    // AFTER the receipt so a failed receipt doesn't leave orphan decisions;
    // a missing DecisionLog row is recoverable, a receipt without its audit
    // context is not.
    if (policyResult) {
      try {
        await logLivePolicyDecisions({
          models: { ReviewLog, ResearchSm2State, ResearchTimingState, DecisionLog },
          participantCode,
          result: policyResult,
          vocabularyId: word.id,
        });
      } catch (logErr) {
        // Audit write failure must not block the study task — log loudly.
        console.error("[research/schedule] DecisionLog write failed", logErr);
      }
    }

    // Do not include condition, scheduler version, weights version, or task
    // generation diagnostics in the participant response.
    return NextResponse.json(sanitiseForClient({
      success: true,
      scheduledAt: issuedAt.toISOString(),
      decisionReceipt: receipt.token,
      task: {
        vocabularyId: word.id,
        word: word.word,
        retrievalType: task.type,
        prompt: task.prompt,
        options: task.options,
        featureVector,
      },
    }));
  } catch (error) {
    // The partial unique index is the race-safe backstop after the read above.
    if ((error as any)?.code === 11000) {
      return NextResponse.json(
        { success: false, code: "active_task", message: "A study task for this word is still awaiting submission" },
        { status: 409 },
      );
    }
    console.error("[research/schedule] failed", error);
    return badRequest("Unable to schedule a study task", 500);
  }
}

