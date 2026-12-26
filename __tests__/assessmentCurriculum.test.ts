jest.mock("@/lib/wordBank", () => ({ getWordById: jest.fn() }));
jest.mock("@/lib/materialApprovalStore", () => ({ reviewsForAge: jest.fn(), materialReviewModel: jest.fn(), reviewScope: jest.fn() }));
import { getWordById } from "@/lib/wordBank";
import { reviewsForAge } from "@/lib/materialApprovalStore";
import { materialHash } from "@/lib/materialApproval";
import { getAgeAssessment } from "@/lib/ageAssessments";
import { requireAssessmentCurriculum } from "@/lib/assessmentCurriculum";
const form = getAgeAssessment("g7_9", "A");
function fixture() {
  const words = form.items.map((i,n) => ({ id:`synthetic-${n}`, word:i.targetWord, definition:i.targetSense }));
  const links = form.items.map((i,n) => ({ targetId:i.targetId,materialItemId:words[n].id,materialRevision:1,confirmedSense:i.targetSense,senseConfirmedBy:"synthetic-teacher",senseConfirmedAt:new Date().toISOString() }));
  const reviews = words.map(w => ({ itemId:w.id,ageGroup:form.ageGroup,status:"approved",contentHash:materialHash(w as any),
    revision:1,reviewedBy:"synthetic-teacher",reviewedAt:new Date(),allowedTypes:[1],tasks:[{type:1,prompt:"Synthetic reviewed practice",expectedAnswer:w.word}] }));
  (getWordById as jest.Mock).mockImplementation(id => words.find(w => w.id===id));
  (reviewsForAge as jest.Mock).mockResolvedValue(reviews);
  return { words,links,reviews };
}
test("whole target set must map to approved training for the same word, sense and age", async()=>{
  const {links}=fixture();await expect(requireAssessmentCurriculum(form,links)).resolves.toBeUndefined();
  await expect(requireAssessmentCurriculum(form,links.slice(1))).rejects.toThrow();
  await expect(requireAssessmentCurriculum(form,[...links.slice(1),links[1]])).rejects.toThrow();
});
test("changed or revoked training cannot support an assessment outcome",async()=>{
  const {links,reviews}=fixture();reviews[0].status="revoked";
  await expect(requireAssessmentCurriculum(form,links)).rejects.toThrow();
  fixture();links[0].materialRevision=9;await expect(requireAssessmentCurriculum(form,links)).rejects.toThrow();
});
test("a similarly named item with another sense is not silently accepted",async()=>{
  const {links}=fixture();links[0].confirmedSense="another target meaning";
  await expect(requireAssessmentCurriculum(form,links)).rejects.toThrow();
});
test("meaning match needs a recorded teacher attestation",async()=>{
  const {links}=fixture();links[0].senseConfirmedBy="";
  await expect(requireAssessmentCurriculum(form,links)).rejects.toThrow();
});
