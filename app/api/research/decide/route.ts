import { unreviewedForm } from "@/lib/researchMaterialGate";
// app/api/research/decide/route.ts
// Endpoint ra quyết định WHEN → WHAT → HOW cho một người tham gia.
//
// Vai trò (bản thảo §3.1–3.4):
//   WHEN — lọc tập mục ĐẾN HẠN theo lịch DART/HLR (intervalDays đóng băng tại
//          lần ôn trước; mục chưa có lịch sử luôn "đến hạn").
//   WHAT — lib/acis.ts chọn một cặp (mục từ, nghĩa đích) trong tập hợp lệ.
//   HOW  — lib/rpts.ts chọn mục tiêu tiếp nhận (R) / sản sinh (P).
//
// Chống rò rỉ thông tin (§3.3): mọi trạng thái chỉ đọc ReviewLog đã ghi
// trước decisionAt; lượt đang chạy chưa tồn tại nên không thể lọt vào
// snapshot. ReviewLog chỉ chứa lượt HOÀN TẤT (có recall); lượt bỏ dở được
// giao nhưng không được ghi như "lượt truy hồi hoàn tất".
//
// Mỗi quyết định ghi một row DecisionLog (proposedAction + candidateSnapshot)
// để giáo viên review/sửa sau — đúng yêu cầu "đề xuất ≠ hành động cuối".
//
// Auth: "Authorization: Bearer <participantToken>" (lib/participantAuth).

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getResearchModels } from "@/lib/researchDbModels";
import { getActiveWords, WordEntry } from "@/lib/wordBank";
import { getDartWeights } from "@/lib/dartWeights";
import {
  buildFeatureVector,
  dartSchedule,
  predictRecall,
  RetrievalType,
} from "@/lib/dart";
import { acisDecide, AcisCandidate, AgeGroupId } from "@/lib/acis";
import { rptsDecide, RptsLearnerItemState } from "@/lib/rpts";
import { verifyRequest } from "@/lib/participantAuth";

export const dynamic = "force-dynamic";

const CEFR_NUM: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };

// Ánh xạ retrievalType → mục tiêu R/P. ĐỀ XUẤT v1 (chờ giáo viên duyệt):
//   d=0 MCQ, d=1 Cloze           → R (tiếp nhận)
//   d=2 ConstrainedGen, d=3 Para → P (sản sinh)
const RECEPTIVE_TYPES = new Set<RetrievalType>([0, 1]);
const PRODUCTIVE_TYPES = new Set<RetrievalType>([2, 3]);

function bad(msg: string, status = 400) {
  return NextResponse.json({ success: false, message: msg }, { status });
}

interface LogRow {
  word: string;
  recall: 0 | 1;
  retrievalType: RetrievalType;
  judgeComposite?: number;
  createdAt: Date;
}

interface WordAgg {
  completed: number;
  correct: number;
  exposuresToday: number;
  lastAt?: Date;
  lastRetrievalType?: RetrievalType;
  lastIntervalDays?: number;
  consecutiveProductive: number;
  completedReceptive: number;
  judgeComposite?: number;
}

export async function POST(req: NextRequest) {
  return unreviewedForm();
  const participantCode = verifyRequest(req.headers.get("authorization"));
  if (!participantCode) {
    return bad("Missing or invalid Authorization: Bearer token.", 401);
  }

  try {
    const { Participant, ReviewLog, DecisionLog } = await getResearchModels();

    const participant = await Participant.findOne({ participantCode }).lean();
    if (!participant) return bad("Unknown participant", 403);
    if ((participant as any).dropoutAt) return bad("Participant has withdrawn", 403);
    if ((participant as any).studyAllocationId) return bad("Use the frozen longitudinal study schedule", 409);

    const ageGroup = (participant as any).ageGroup as AgeGroupId | undefined;
    if (!ageGroup) {
      return bad(
        "Participant chưa có ageGroup — cần cập nhật hồ sơ tham gia " +
          "(g7_9 | g11_12 | g15_16 | g18_19) trước khi chạy policy.",
        409,
      );
    }

    const decisionAt = new Date();
    const startOfDay = new Date(decisionAt);
    startOfDay.setHours(0, 0, 0, 0);
    const weights = getDartWeights();

    // ---- 1. Lịch sử ReviewLog (chỉ lượt hoàn tất; sort tăng dần theo thời gian) ----
    const logs = (await ReviewLog.find({ userId: participantCode })
      .sort({ createdAt: 1 })
      .select({
        word: 1, recall: 1, retrievalType: 1,
        judgeComposite: 1, createdAt: 1,
      })
      .lean()) as unknown as LogRow[];

    const wordMeta = new Map<string, WordEntry>(
      getActiveWords().map((w) => [w.word, w]),
    );

    // ---- 2. Gom trạng thái theo từng từ ----
    const byWord = new Map<string, WordAgg>();
    const aggFor = (w: string): WordAgg => {
      let a = byWord.get(w);
      if (!a) {
        a = {
          completed: 0, correct: 0, exposuresToday: 0,
          consecutiveProductive: 0, completedReceptive: 0,
        };
        byWord.set(w, a);
      }
      return a;
    };

    for (const l of logs) {
      const a = aggFor(l.word);
      const rt = l.retrievalType;
      const at = new Date(l.createdAt);

      a.completed += 1;
      if (l.recall === 1) a.correct += 1;
      if (at >= startOfDay) a.exposuresToday += 1;
      if (typeof l.judgeComposite === "number") a.judgeComposite = l.judgeComposite;
      if (RECEPTIVE_TYPES.has(rt)) a.completedReceptive += 1;

      // Lịch kế tiếp tại thời điểm hoàn tất lần này — dùng feature vector
      // của CHÍNH lượt đó (đúng như scheduler đã tính khi giao bài).
      const meta = wordMeta.get(l.word);
      const cefr = CEFR_NUM[meta?.cefrBand ?? "B1"] ?? 2;
      const x = buildFeatureVector({
        cefr,
        wordFrequency: 1000,
        userAverageAccuracy: a.correct / a.completed,
        timesReviewed: a.completed,
        recentJudgeComposite: a.judgeComposite,
      });
      const sched = dartSchedule(weights, x, rt, 0.9);
      a.lastAt = at;
      a.lastRetrievalType = rt;
      a.lastIntervalDays = sched.intervalDays;
    }

    // consecutiveProductive: số lượt P LIÊN TIẾP ở đuôi log của mỗi từ
    // (duyệt ngược; dừng khi gặp lượt R đầu tiên).
    const tailStreak = new Map<string, number>();
    const tailDone = new Set<string>();
    for (let i = logs.length - 1; i >= 0; i--) {
      const l = logs[i];
      if (tailDone.has(l.word)) continue;
      if (PRODUCTIVE_TYPES.has(l.retrievalType)) {
        tailStreak.set(l.word, (tailStreak.get(l.word) ?? 0) + 1);
      } else {
        tailDone.add(l.word);
        if (!tailStreak.has(l.word)) tailStreak.set(l.word, 0);
      }
    }
    for (const [w, a] of byWord) {
      a.consecutiveProductive = tailStreak.get(w) ?? 0;
    }

    // ---- 3. Candidates trên toàn bộ word bank active ----
    const activeWords = getActiveWords();
    const coveredCount = activeWords.filter((w) => (byWord.get(w.word)?.completed ?? 0) > 0).length;
    const coverageShare = () =>
      activeWords.length ? 1 - coveredCount / activeWords.length : 0;

    const candidates: AcisCandidate[] = activeWords.map((w) => {
      const a = byWord.get(w.word);
      const isNew = !a || a.completed === 0;
      let predictedRecall = 0;
      let due = true;
      let halfLife = 1;
      if (!isNew && a?.lastAt) {
        // half-life tại lần ôn gần nhất: suy ngược từ p̂? Không đủ — tính lại
        // bằng dartSchedule tại lastRetrievalType với feature vector hiện tại.
        const cefr = CEFR_NUM[w.cefrBand] ?? 2;
        const x = buildFeatureVector({
          cefr,
          wordFrequency: 1000,
          userAverageAccuracy: a.correct / a.completed,
          timesReviewed: a.completed,
          recentJudgeComposite: a.judgeComposite,
        });
        const sched = dartSchedule(weights, x, a.lastRetrievalType ?? 0, 0.9);
        halfLife = sched.halfLife;
        const elapsed = (decisionAt.getTime() - a.lastAt.getTime()) / 86_400_000;
        predictedRecall = predictRecall(halfLife, elapsed);
        due = elapsed >= (a.lastIntervalDays ?? sched.intervalDays);
      }
      return {
        itemId: w.id,
        senseId: w.id, // bank hiện 1 nghĩa/mục; tách nghĩa đích khi mở rộng
        materialVersion: "wordbank@frozen",
        programPriority: w.cefrBand === "B2" ? 0.6 : 0.4,
        approved: w.pilotStatus !== "removed",
        predictedRecall,
        due,
        completedAttempts: a?.completed ?? 0,
        exposuresToday: a?.exposuresToday ?? 0,
        isNew,
      };
    });

    // ---- 4. ACIS (WHAT) ----
    const acis = acisDecide({
      decisionAt: decisionAt.toISOString(),
      candidates,
      coverageShare: () => coverageShare(),
    });

    // ---- 5. RPTS (HOW) — chỉ khi ACIS chọn được mục ----
    let rpts = null;
    if (acis.selected) {
      const itemId = acis.selected.itemId;
      const cand = candidates.find((c) => c.itemId === itemId);
      const meta = activeWords.find((w) => w.id === itemId);
      const a = meta ? byWord.get(meta.word) : undefined;
      const state: RptsLearnerItemState = {
        predictedRecall: cand?.predictedRecall ?? 0,
        completedReceptive: a?.completedReceptive ?? 0,
        consecutiveProductive: a?.consecutiveProductive ?? 0,
      };
      rpts = rptsDecide({
        decisionAt: decisionAt.toISOString(),
        ageGroup,
        state,
      });
    }

    // ---- 6. Ghi DecisionLog (proposed) ----
    const sessionId = req.headers.get("x-session-id") ?? undefined;

    const whenDoc = await DecisionLog.create({
      decisionId: randomUUID(),
      participantCode,
      sessionId,
      decisionType: "WHEN",
      decisionAt,
      snapshotCutoff: decisionAt,
      policyName: "dart-interval",
      policyVersion: "when@1.0.0",
      proposedAction: {
        rule: "intervalDays tu dartSchedule; muc chua co lich su tinh den han",
        dueCount: candidates.filter((c) => c.due).length,
        totalCandidates: candidates.length,
      },
      reason: "WHEN: loc tap den han truoc khi ACIS chon.",
    });

    const whatDoc = await DecisionLog.create({
      decisionId: randomUUID(),
      participantCode,
      sessionId,
      decisionType: "WHAT",
      itemId: acis.selected?.itemId,
      senseId: acis.selected?.senseId,
      decisionAt,
      snapshotCutoff: decisionAt,
      policyName: "acis",
      policyVersion: acis.policyVersion,
      weightsVersion: acis.weightsVersion,
      materialVersion: acis.selected?.materialVersion,
      proposedAction: acis as unknown as Record<string, unknown>,
      candidateSnapshot: acis.candidateScores.slice(0, 500),
      reason: acis.reason,
    });

    const howDoc = rpts
      ? await DecisionLog.create({
          decisionId: randomUUID(),
          participantCode,
          sessionId,
          decisionType: "HOW",
          itemId: acis.selected!.itemId,
          senseId: acis.selected!.senseId,
          decisionAt,
          snapshotCutoff: decisionAt,
          policyName: "rpts",
          policyVersion: rpts.policyVersion,
          proposedAction: rpts as unknown as Record<string, unknown>,
          reason: rpts.reason,
        })
      : null;

    return NextResponse.json({
      success: true,
      decisionAt: decisionAt.toISOString(),
      when: {
        dueCount: candidates.filter((c) => c.due).length,
        total: candidates.length,
      },
      what: acis,
      how: rpts,
      decisionLogIds: {
        when: whenDoc._id,
        what: whatDoc._id,
        how: howDoc?._id ?? null,
      },
    });
  } catch (err: any) {
    console.error("/api/research/decide error:", err);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}
