import { buildFeatureVector, dartSchedule, DEFAULT_DART_WEIGHTS } from "@/lib/dart";
import { calculateNextReview } from "@/lib/spacedRepetition";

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
}

// Teaching-only, fixed fallback coefficients. This is an engineering prototype,
// not a fitted research model or evidence of improved learning.
export function scheduleTeachingReview(word: TeachingWordState, algorithm: TeachingAlgorithm, quality: number, now = new Date()) {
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
  const estimate = dartSchedule(weights, features, 0); // flashcard recognition only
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
