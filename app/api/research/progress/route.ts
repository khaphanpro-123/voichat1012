// app/api/research/progress/route.ts
// Participant-facing study progress — powers /research/progress.
//
// Returns ONLY what the learner needs for motivation/compliance:
//   - days studied, current streak, total reviews
//   - words due now / words completed
//   - enrolment date, last activity
//
// Blinding: this endpoint NEVER returns `condition`, arm labels, scheduler
// versions, or retrieval-type breakdowns. A participant inspecting their own
// progress must not be able to infer their arm.
//
// Auth: "Authorization: Bearer <participantToken>" (HMAC, lib/participantAuth).

import { NextRequest, NextResponse } from "next/server";
import { connectResearchDB } from "@/lib/researchDb";
import { getResearchModels } from "@/lib/researchDbModels";
import { verifyRequest } from "@/lib/participantAuth";
import { getActiveWords } from "@/lib/wordBank";

export const dynamic = "force-dynamic";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  const participantCode = verifyRequest(req.headers.get("authorization"));
  if (!participantCode) return badRequest("Missing or invalid Authorization: Bearer token", 401);

  try {
    await connectResearchDB();
    const { Participant, ReviewLog, ResearchSm2State, ResearchTimingState } =
      await getResearchModels();

    const participant = await Participant.findOne({ participantCode }).lean();
    if (!participant) return badRequest("Unknown participant", 403);
    if ((participant as any).studyAllocationId) return badRequest("Use the scoped longitudinal study progress endpoint", 409);
    const p: any = participant;

    const now = new Date();

    // ---- Review history ----------------------------------------------------
    const reviews = await ReviewLog.find({ userId: participantCode })
      .select({ createdAt: 1, vocabularyId: 1 })
      .lean();

    const totalReviews = reviews.length;
    const studyDays = new Set<string>();
    let lastReviewAt: Date | null = null;
    const completedWords = new Set<string>();
    for (const r of reviews as any[]) {
      if (r.createdAt) studyDays.add(dayKey(new Date(r.createdAt)));
      if (r.vocabularyId) completedWords.add(String(r.vocabularyId));
      const t = r.createdAt ? new Date(r.createdAt).getTime() : 0;
      if (!lastReviewAt || t > lastReviewAt.getTime()) lastReviewAt = new Date(t);
    }

    // Current streak: consecutive study days ending today (or yesterday —
    // a learner who hasn't opened the app yet today keeps yesterday's streak).
    const today = dayKey(now);
    const yesterday = dayKey(new Date(now.getTime() - DAY_MS));
    let streak = 0;
    const anchor = studyDays.has(today) ? now : studyDays.has(yesterday) ? new Date(now.getTime() - DAY_MS) : null;
    if (anchor) {
      const cursor = new Date(anchor);
      while (studyDays.has(dayKey(cursor))) {
        streak++;
        cursor.setTime(cursor.getTime() - DAY_MS);
      }
    }

    // ---- Due-word accounting ----------------------------------------------
    // A word is "due" when the server would accept a schedule call for it:
    // no state row yet, or nextReviewDate <= now. Mirrors the checks in
    // /api/research/schedule — keep them in sync.
    const condition = p.condition as "sm2" | "hlr" | "dart";
    const activeWords = getActiveWords();
    let dueNow = 0;
    let scheduledAhead = 0;

    if (condition === "sm2") {
      const states = await ResearchSm2State.find({ participantCode })
        .select({ vocabularyId: 1, nextReviewDate: 1 })
        .lean();
      const byWord = new Map((states as any[]).map((s) => [s.vocabularyId, s]));
      for (const w of activeWords) {
        const s = byWord.get(w.id);
        if (!s || new Date(s.nextReviewDate) <= now) dueNow++;
        else scheduledAhead++;
      }
    } else {
      const states = await ResearchTimingState.find({ participantCode, condition })
        .select({ vocabularyId: 1, nextReviewDate: 1 })
        .lean();
      const byWord = new Map((states as any[]).map((s) => [s.vocabularyId, s]));
      for (const w of activeWords) {
        const s = byWord.get(w.id);
        if (!s || new Date(s.nextReviewDate) <= now) dueNow++;
        else scheduledAhead++;
      }
    }

    return NextResponse.json({
      success: true,
      participantCode,
      enrolledAt: p.enrolledAt,
      cefrLevel: p.cefrLevel,
      ageGroup: p.ageGroup ?? null,
      withdrawn: Boolean(p.dropoutAt),
      stats: {
        daysStudied: studyDays.size,
        currentStreak: streak,
        totalReviews,
        wordsCompleted: completedWords.size,
        wordsDueNow: dueNow,
        wordsScheduledAhead: scheduledAhead,
        wordsTotal: activeWords.length,
        lastReviewAt: lastReviewAt ? lastReviewAt.toISOString() : null,
        lastActiveAt: p.lastActiveAt ?? null,
      },
    });
  } catch (err) {
    console.error("/api/research/progress error:", err);
    return badRequest("Server error", 500);
  }
}
