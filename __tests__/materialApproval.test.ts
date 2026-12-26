import { isApproved, materialHash, validateTasks, type MaterialReview } from "@/lib/materialApproval";
import { getActiveWords } from "@/lib/wordBank";
const word = getActiveWords()[0];
function approved(): MaterialReview { return { itemId: word.id, ageGroup: "g15_16", contentHash: materialHash(word),
  status: "approved", allowedTypes: [1], tasks: [{ type: 1, prompt: "Synthetic prompt", expectedAnswer: "synthetic" }],
  reviewedBy: "synthetic-teacher", reviewedAt: new Date(), revision: 1 }; }
test("only current content, exact group and explicit teacher approval can serve", () => {
  expect(isApproved(word, approved(), "g15_16")).toBe(true);
  for (const r of [null, { ...approved(), status: "revoked" }, { ...approved(), reviewedBy: "" },
    { ...approved(), tasks: [] }, { ...approved(), contentHash: "old" }]) expect(isApproved(word, r as any, "g15_16")).toBe(false);
  expect(isApproved(word, approved(), "g7_9")).toBe(false);
  expect(isApproved({ ...word, definition: "changed wording" }, approved(), "g15_16")).toBe(false);
});
test("approval needs reviewed task text and correct MCQ options", () => {
  expect(() => validateTasks([], [1])).toThrow();
  expect(() => validateTasks([{ type: 0, prompt: "q", expectedAnswer: "a", options: ["b", "c", "d", "e"] }], [0])).toThrow();
  expect(() => validateTasks(approved().tasks, [1])).not.toThrow();
});
