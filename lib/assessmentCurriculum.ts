import { getWordById } from "./wordBank";
import { isApproved } from "./materialApproval";
import { reviewsForAge, materialReviewModel, reviewScope } from "./materialApprovalStore";
import type { ClientSession } from "mongoose";
import type { AssessmentForm } from "./ageAssessments";
export type CurriculumLink = { targetId: string; materialItemId: string; materialRevision: number; confirmedSense: string;
  senseConfirmedBy: string; senseConfirmedAt: string | Date };
/** Never interpret a test on unrelated words as an outcome of the training bank. */
export async function requireAssessmentCurriculum(form: AssessmentForm, links: CurriculumLink[], session?: ClientSession) {
  if (!Array.isArray(links) || links.length !== form.items.length || new Set(links.map(x => x.targetId)).size !== form.items.length) throw new Error("Complete curriculum mapping required");
  const Model = session ? await materialReviewModel() : null;
  const reviews = session ? await Model!.find(reviewScope(form.ageGroup)).session(session).lean() as any[] : await reviewsForAge(form.ageGroup);
  for (const item of form.items) {
    const link = links.find(x => x.targetId === item.targetId);
    const word = link ? getWordById(link.materialItemId) : undefined;
    const review = word ? reviews.find(r => r.itemId === word.id) : undefined;
    // Meaning equivalence is an explicit teacher attestation, not inferred
    // from spelling or automatically verified translation.
    if (!link || !link.senseConfirmedBy || !Number.isFinite(new Date(link.senseConfirmedAt).getTime()) || !word || word.word.toLowerCase() !== item.targetWord.toLowerCase() || link.confirmedSense !== item.targetSense ||
        !isApproved(word, review, form.ageGroup) || review.revision !== link.materialRevision) throw new Error("Curriculum item/sense is missing, changed or unapproved");
    if (session) {
      const locked = await Model!.updateOne({ _id: review._id, revision: review.revision, status: "approved" }, { $inc: { useChecks: 1 } }, { session });
      if (!locked.matchedCount) throw new Error("Curriculum approval changed");
    }
  }
}
