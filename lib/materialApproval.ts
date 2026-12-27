import { createHash } from "crypto";
import type { AgeGroupId } from "./acis";
import type { ResearchVocabularyEntry as WordEntry } from "./researchVocabulary";

export const MATERIAL_VERSION = "wordbank-reviewed@1";
export const STUDY_ID = "dart-framework-v1";
export type ApprovedTask = { type: 0 | 1 | 2 | 3; prompt: string; options?: string[]; expectedAnswer: string };
export type MaterialReview = { itemId: string; ageGroup: AgeGroupId; contentHash: string;
  status: "pending" | "approved" | "rejected" | "revoked"; allowedTypes: number[];
  tasks: ApprovedTask[]; reviewedBy?: string; reviewedAt?: Date; revision: number; _id?: unknown };

/** Hash the entire source item; any wording/answer change invalidates approval. */
export function materialHash(word: WordEntry): string {
  return createHash("sha256").update(JSON.stringify({ version: MATERIAL_VERSION, word })).digest("hex");
}

export function isApproved(word: WordEntry, review: MaterialReview | null | undefined, ageGroup: string): review is MaterialReview {
  return !!review && review.status === "approved" && review.ageGroup === ageGroup &&
    (!("ageGroup" in word) || word.ageGroup===ageGroup) &&
    review.itemId === word.id && review.contentHash === materialHash(word) &&
    !!review.reviewedBy && !!review.reviewedAt && review.allowedTypes.length > 0 &&
    review.allowedTypes.every(t => [0, 1, 2, 3].includes(t) && review.tasks.some(x => x.type === t && x.prompt.trim() && x.expectedAnswer.trim()));
}

export function validateTasks(tasks: unknown, allowedTypes: unknown): asserts tasks is ApprovedTask[] {
  if (!Array.isArray(allowedTypes) || !allowedTypes.length || new Set(allowedTypes).size !== allowedTypes.length ||
      allowedTypes.some(t => !Number.isInteger(t) || ![0, 1, 2, 3].includes(t)) || !Array.isArray(tasks)) throw new Error("Invalid allowed task types");
  for (const type of allowedTypes) {
    const matches = tasks.filter(t => t?.type === type);
    if (matches.length !== 1 || typeof matches[0].prompt !== "string" || !matches[0].prompt.trim() ||
        typeof matches[0].expectedAnswer !== "string" || !matches[0].expectedAnswer.trim()) throw new Error("Each allowed type needs one reviewed prompt and answer");
    if (type === 0 && (!Array.isArray(matches[0].options) || matches[0].options.length !== 4 ||
        !matches[0].options.includes(matches[0].expectedAnswer))) throw new Error("MCQ needs four options including its answer");
  }
}
