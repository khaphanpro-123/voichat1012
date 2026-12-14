jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: jest.fn(), getAppDbName: () => process.env.MONGO_DB ?? "viettalk" }));
jest.mock("@/lib/previewAccountGuard", () => ({ hasActivePreviewAccount: jest.fn(async () => true) }));

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import getClientPromise from "@/lib/mongodb";
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";
import { GET, POST } from "@/app/api/teaching-review/route";
import { buildTeachingTask, scheduleTeachingReview } from "@/lib/teachingScheduler";

const owner = "0123456789abcdef01234567";
const wordId = "abcdef0123456789abcdef01";
const session = getServerSession as jest.Mock;
const client = getClientPromise as jest.Mock;
const findOne = jest.fn();
const find = jest.fn();
const updateOne = jest.fn();
const db = jest.fn(() => ({ collection: () => ({ findOne, find, updateOne }) }));
const post = (body: unknown) => new NextRequest("https://example.test/api/teaching-review", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("teaching-only scheduler API", () => {
  const priorDbName = process.env.MONGO_DB;
  beforeEach(() => {
    delete process.env.MONGO_DB;
    jest.clearAllMocks();
    session.mockResolvedValue({ user: { id: owner } });
    client.mockResolvedValue({ db });
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(true);
    findOne.mockResolvedValue({ _id: { toString: () => wordId }, userId: owner,
      word: "book", meaning: "sách", level: "beginner", timesReviewed: 0, timesCorrect: 0 });
    updateOne.mockResolvedValue({ matchedCount: 1 });
    find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) });
  });
  afterAll(() => {
    if (priorDbName === undefined) delete process.env.MONGO_DB;
    else process.env.MONGO_DB = priorDbName;
  });

  it("uses the isolated Preview database when MONGO_DB is set", async () => {
    process.env.MONGO_DB = "classroom_preview";
    expect((await GET(new NextRequest("https://example.test/api/teaching-review"))).status).toBe(200);
    expect(db).toHaveBeenCalledWith("classroom_preview");
  });

  it("reads owner-scoped committed teaching progress without issuing decisions or leaking raw records", async () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const vocabularyFind = jest.fn(() => ({ sort: () => ({ limit: () => ({ toArray: async () => [
      { _id: wordId, word: "book", teachingAlgorithm: "sm2", timesReviewed: 1,
        lastReviewedAt: now, nextReviewDate: now, userId: owner, secret: "synthetic-private-field" },
    ] }) }) }));
    const aggregate = jest.fn(() => ({ toArray: async () => [{ vocabularyCount: 1, reviewCounterTotal: 1, dueCount: 0 }] }));
    const receiptFind = jest.fn(() => ({ sort: () => ({ limit: () => ({ toArray: async () => [
      { _id: "111111111111111111111111", answeredAt: now, algorithm: "dart", taskFormat: 1,
        selectedContent: { senseText: "sách", contextText: "private synthetic context" }, response: { quality: 4 },
        userId: owner, prediction: 0.5 },
    ] }) }) }));
    const collection = jest.fn((name: string) => name === "vocabulary"
      ? { find: vocabularyFind, aggregate } : { find: receiptFind });
    db.mockReturnValueOnce({ collection } as any);
    const response = await GET(new NextRequest("https://example.test/api/teaching-review?view=progress&userId=victim"));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(aggregate.mock.calls[0][0][0]).toEqual({ $match: { userId: owner } });
    expect(vocabularyFind.mock.calls[0][0].userId).toBe(owner);
    expect(receiptFind.mock.calls[0][0]).toEqual({ userId: owner, status: "answered" });
    expect(collection.mock.calls.map(call => call[0])).toEqual(["vocabulary", "vocabulary", "teaching_exposures"]);
    expect(result.progress).toEqual({ vocabularyCount: 1, reviewCounterTotal: 1, dueCount: 0 });
    expect(result.recentWords[0]).not.toHaveProperty("secret");
    expect(result.receipts[0]).not.toHaveProperty("prediction");
    expect(JSON.stringify(result)).not.toContain("private synthetic context");
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("does not present a database failure as empty teaching progress", async () => {
    client.mockRejectedValueOnce(new Error("synthetic database failure"));
    const response = await GET(new NextRequest("https://example.test/api/teaching-review?view=progress"));
    expect(response.status).toBe(500);
    expect((await response.json()).success).toBe(false);
  });

  it("denies guests and revoked accounts access to teaching progress", async () => {
    session.mockResolvedValueOnce(null);
    expect((await GET(new NextRequest("https://example.test/api/teaching-review?view=progress"))).status).toBe(401);
    (hasActivePreviewAccount as jest.Mock).mockResolvedValueOnce(false);
    expect((await GET(new NextRequest("https://example.test/api/teaching-review?view=progress"))).status).toBe(401);
    expect(client).not.toHaveBeenCalled();
  });

  it("rejects guests before database access", async () => {
    session.mockResolvedValue(null);
    expect((await GET(new NextRequest("https://example.test/api/teaching-review"))).status).toBe(401);
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "sm2" }))).status).toBe(401);
    expect(client).not.toHaveBeenCalled();
  });

  it("rejects a revoked Preview account before vocabulary reads or writes", async () => {
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(false);
    expect((await GET(new NextRequest("https://example.test/api/teaching-review"))).status).toBe(401);
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "sm2" }))).status).toBe(401);
    expect(client).not.toHaveBeenCalled();
  });

  it("uses only the session owner and the same viettalk collection as /api/vocabulary", async () => {
    const response = await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "dart", userId: "victim" }));
    expect(response.status).toBe(200);
    expect(db).toHaveBeenCalledWith("viettalk");
    expect(findOne).toHaveBeenCalledWith({ _id: expect.anything(), userId: owner });
    const [filter, update] = updateOne.mock.calls[0];
    expect(filter.userId).toBe(owner);
    expect(update.$set.teachingAlgorithm).toBe("dart");
    expect(update.$set.teachingWeightsVersion).toBe("fixed-demo-v1");
    expect(update.$set.timesReviewed).toBe(1);
    expect(update.$set.lastTeachingRetrievalType).toBe(0);
    expect(filter.teachingAlgorithm).toEqual({ $exists: false });
  });

  it("does not update another owner's word", async () => {
    findOne.mockResolvedValue(null);
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "hlr", userId: "victim" }))).status).toBe(404);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("locks each word to its first teaching algorithm", async () => {
    findOne.mockResolvedValue({ _id: { toString: () => wordId }, word: "book", userId: owner,
      teachingAlgorithm: "hlr", timesReviewed: 1, example: "I read a book." });
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "dart" }))).status).toBe(409);
    expect(updateOne).not.toHaveBeenCalled();
    const response = await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "hlr" }));
    expect(response.status).toBe(200);
    expect(updateOne.mock.calls[0][0].teachingAlgorithm).toBe("hlr");
  });

  it("ignores a client retrieval override and stores the server task type", async () => {
    findOne.mockResolvedValue({ _id: { toString: () => wordId }, word: "book", userId: owner,
      timesReviewed: 1, example: "I read a book." });
    const response = await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "dart", retrievalType: 3 }));
    expect(response.status).toBe(200);
    expect((await response.json()).retrievalType).toBe(1);
    expect(updateOne.mock.calls[0][1].$set.lastTeachingRetrievalType).toBe(1);
  });

  it("queries due words only for the session owner and returns no raw document", async () => {
    const toArray = jest.fn().mockResolvedValue([{ _id: { toString: () => wordId }, word: "book", meaning: "sách", example: "I read a book.",
      timesReviewed: 1, teachingAlgorithm: "dart", password: "do-not-return" }]);
    find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray }) }) });
    const response = await GET(new NextRequest("https://example.test/api/teaching-review?userId=victim"));
    expect(find.mock.calls[0][0].userId).toBe(owner);
    const returned = (await response.json()).words[0];
    expect(returned).not.toHaveProperty("password");
    expect(returned.teachingAlgorithm).toBe("dart");
    expect(returned.task.type).toBe(1);
  });

  it.each(["carts", "unknown", null, undefined])("rejects algorithm %s", async (algorithm) => {
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm }))).status).toBe(400);
    expect(client).not.toHaveBeenCalled();
  });

  it.each(["4", -1, 2.5, 6, null])("rejects quality %s", async (quality) => {
    expect((await POST(post({ vocabularyId: wordId, quality, algorithm: "sm2" }))).status).toBe(400);
    expect(client).not.toHaveBeenCalled();
  });

  it("rejects malformed object ids and malformed JSON", async () => {
    expect((await POST(post({ vocabularyId: { $ne: null }, quality: 4, algorithm: "sm2" }))).status).toBe(400);
    const bad = new NextRequest("https://example.test/api/teaching-review", { method: "POST", body: "{" });
    expect((await POST(bad)).status).toBe(400);
    expect(client).not.toHaveBeenCalled();
  });

  it("returns 409 on concurrent update instead of claiming a save", async () => {
    updateOne.mockResolvedValue({ matchedCount: 0 });
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "dart" }))).status).toBe(409);
  });

  it("derives all four teaching task formats from server-held content and review count", () => {
    const word = { word: "book", meaning: "sách", example: "I read a book." };
    expect([0, 1, 2, 3].map((timesReviewed) => buildTeachingTask({ ...word, timesReviewed }).type)).toEqual([0, 1, 2, 3]);
    expect(buildTeachingTask({ ...word, timesReviewed: 1 }).prompt).toContain("____");
    expect(buildTeachingTask({ ...word, timesReviewed: 2 }).prompt).toContain("câu mới");
    expect(buildTeachingTask({ ...word, timesReviewed: 3 }).prompt).toContain("Viết lại");
    expect(buildTeachingTask({ word: "book", timesReviewed: 1 }).type).toBe(0);
  });

  it("keeps HLR nested at alpha zero and lets DART differ after a harder retrieval", () => {
    const word = { level: "intermediate", timesReviewed: 2, timesCorrect: 1 };
    const now = new Date("2026-12-03T00:00:00.000Z");
    const hlr = scheduleTeachingReview(word, "hlr", 5, now, 2);
    const dart = scheduleTeachingReview(word, "dart", 5, now, 2);
    expect(hlr.weights).toBe("fixed-demo-v1");
    expect(dart.weights).toBe("fixed-demo-v1");
    expect(dart.halfLife!).toBeGreaterThan(hlr.halfLife!);
    expect(scheduleTeachingReview(word, "hlr", 5, now, 0).halfLife).toBeCloseTo(hlr.halfLife!, 8);
    expect(scheduleTeachingReview(word, "sm2", 5, now).weights).toBeNull();
  });
});
