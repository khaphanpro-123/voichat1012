import { buildFeatureVector, dartSchedule, DEFAULT_DART_WEIGHTS, halfLife, predictRecall } from "@/lib/dart";
import { calculateNextReview } from "@/lib/spacedRepetition";
import type { RetrievalType } from "@/lib/dart";

export type TeachingAlgorithm = "sm2" | "hlr" | "dart";

export function isTeachingAlgorithm(value: unknown): value is TeachingAlgorithm {
  return value === "sm2" || value === "hlr" || value === "dart";
}

export interface TeachingWordState {
  level?: string;
  easeFactor?: number;
  interval?: number;
  repetitions?: number;
  nextReviewDate?: Date | string;
  timesReviewed?: number;
  timesCorrect?: number;
  word?: string;
  meaning?: string;
  example?: string;
  lastTeachingRetrievalType?: RetrievalType;
  lastReviewedAt?: Date | string;
}

export function previousCompletedTeachingTask(word: TeachingWordState): RetrievalType | null {
  const reviewed = Math.max(0, word.timesReviewed ?? 0);
  if (reviewed === 0) return null;
  if (![0, 1, 2, 3].includes(word.lastTeachingRetrievalType as number) || !word.lastReviewedAt) {
    throw new Error("Missing previous completed teaching task");
  }
  return word.lastTeachingRetrievalType!;
}

export function predictTeachingRecallBeforeResponse(word: TeachingWordState, algorithm: TeachingAlgorithm, now: Date) {
  const previousCompletedType = previousCompletedTeachingTask(word);
  if (algorithm === "sm2") return null;
  const reviewed = Math.max(0, word.timesReviewed ?? 0);
  const correct = Math.min(reviewed, Math.max(0, word.timesCorrect ?? 0));
  const features = buildFeatureVector({
    cefr: word.level === "beginner" ? 0 : word.level === "advanced" ? 4 : 2,
    wordFrequency: 1000, userAverageAccuracy: reviewed ? correct / reviewed : 0.5,
    timesReviewed: reviewed, recentJudgeComposite: 0.5,
  });
  const weights = algorithm === "hlr" ? { ...DEFAULT_DART_WEIGHTS, alpha: 0 } : DEFAULT_DART_WEIGHTS;
  const h = halfLife(weights.theta, weights.alpha, features, previousCompletedType ?? 0);
  const previousAt = word.lastReviewedAt ? new Date(word.lastReviewedAt).getTime() : now.getTime();
  if (!Number.isFinite(h) || h <= 0 || !Number.isFinite(previousAt) || previousAt > now.getTime()) {
    throw new Error("Invalid prior teaching state");
  }
  const elapsedDays = Math.max(0, (now.getTime() - previousAt) / 86400000);
  return { predictedRecall: predictRecall(h, elapsedDays), halfLifeDays: h,
    previousCompletedTaskFormat: previousCompletedType ?? null, weightsVersion: "fixed-demo-v1" as const };
}

export function buildTeachingTask(word: TeachingWordState): { type: RetrievalType; prompt: string; answerHint: string } {
  const term = word.word?.trim() ?? "";
  const example = word.example?.trim() ?? "";
  const count = Math.max(0, Math.floor(word.timesReviewed ?? 0));
  const step = count % 4;
  if (step === 1 && term && example) {
    const at = example.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (at >= 0) return { type: 1, prompt: `Điền từ còn thiếu: ${example.slice(0, at)}____${example.slice(at + term.length)}`,
      answerHint: `${term} — ${word.meaning ?? ""}` };
  }
  if (step === 2 && term && example) return { type: 2, prompt: `Tự viết một câu mới có từ “${term}”.`,
    answerHint: `Câu tham khảo: ${example}` };
  if (step === 3 && example) return { type: 3, prompt: `Viết lại câu sau theo cách khác nhưng giữ ý chính: ${example}`,
    answerHint: `Từ gợi ý: ${term} — ${word.meaning ?? ""}` };
  return { type: 0, prompt: `Bạn có nhớ nghĩa của “${term}” không?`, answerHint: word.meaning ?? "Chưa có nghĩa" };
}

// Teaching-only, fixed fallback coefficients. This is an engineering prototype,
// not a fitted research model or evidence of improved learning.
export function scheduleTeachingReview(word: TeachingWordState, algorithm: TeachingAlgorithm, quality: number,
  now = new Date(), retrievalType: RetrievalType = buildTeachingTask(word).type) {
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) throw new Error("Invalid quality");
  if (!isTeachingAlgorithm(algorithm)) throw new Error("Invalid algorithm");
  if (algorithm === "sm2") {
    const result = calculateNextReview({
      easeFactor: Number.isFinite(word.easeFactor) ? word.easeFactor! : 2.5,
      interval: Number.isFinite(word.interval) ? word.interval! : 0,
      repetitions: Number.isFinite(word.repetitions) ? word.repetitions! : 0,
      nextReviewDate: word.nextReviewDate ? new Date(word.nextReviewDate) : now,
    }, quality);
    return { ...result, halfLife: null, weights: null };
  }

  const level = word.level === "beginner" ? 0 : word.level === "advanced" ? 4 : 2;
  const reviewed = Math.max(0, word.timesReviewed ?? 0);
  const correct = Math.min(reviewed, Math.max(0, word.timesCorrect ?? 0));
  const features = buildFeatureVector({
    cefr: level,
    wordFrequency: 1000, // fixed neutral teaching placeholder, not corpus evidence
    userAverageAccuracy: reviewed ? correct / reviewed : 0.5,
    timesReviewed: reviewed,
    recentJudgeComposite: 0.5, // no paid judge or research data
  });
  const weights = algorithm === "hlr"
    ? { ...DEFAULT_DART_WEIGHTS, alpha: 0 }
    : DEFAULT_DART_WEIGHTS;
  const estimate = dartSchedule(weights, features, retrievalType);
  if (!Number.isFinite(estimate.halfLife) || !Number.isFinite(estimate.intervalDays)) {
    throw new Error("Invalid schedule estimate");
  }
  const interval = Math.max(1, Math.min(365, Math.round(quality >= 3 ? estimate.intervalDays : estimate.intervalDays * 0.3)));
  const nextReviewDate = new Date(now.getTime() + interval * 86400000);
  return {
    easeFactor: Number.isFinite(word.easeFactor) ? word.easeFactor! : 2.5,
    interval,
    repetitions: quality >= 3 ? Math.max(0, word.repetitions ?? 0) + 1 : 0,
    nextReviewDate,
    halfLife: estimate.halfLife,
    weights: "fixed-demo-v1" as const,
  };
}
