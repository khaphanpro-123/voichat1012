jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: jest.fn() }));

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import getClientPromise from "@/lib/mongodb";
import { GET, POST } from "@/app/api/teaching-review/route";
import { scheduleTeachingReview } from "@/lib/teachingScheduler";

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
  beforeEach(() => {
    jest.clearAllMocks();
    session.mockResolvedValue({ user: { id: owner } });
    client.mockResolvedValue({ db });
    findOne.mockResolvedValue({ _id: { toString: () => wordId }, userId: owner,
      word: "book", meaning: "sách", level: "beginner", timesReviewed: 0, timesCorrect: 0 });
    updateOne.mockResolvedValue({ matchedCount: 1 });
    find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) });
  });

  it("rejects guests before database access", async () => {
    session.mockResolvedValue(null);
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
  });

  it("does not update another owner's word", async () => {
    findOne.mockResolvedValue(null);
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "hlr", userId: "victim" }))).status).toBe(404);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("queries due words only for the session owner and returns no raw document", async () => {
    const toArray = jest.fn().mockResolvedValue([{ _id: { toString: () => wordId }, word: "book", meaning: "sách", password: "do-not-return" }]);
    find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray }) }) });
    const response = await GET(new NextRequest("https://example.test/api/teaching-review?userId=victim"));
    expect(find.mock.calls[0][0].userId).toBe(owner);
    expect((await response.json()).words[0]).not.toHaveProperty("password");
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

  it("keeps HLR nested at alpha zero and reports the same timing for recognition flashcards", () => {
    const word = { level: "intermediate", timesReviewed: 2, timesCorrect: 1 };
    const now = new Date("2026-12-03T00:00:00.000Z");
    const hlr = scheduleTeachingReview(word, "hlr", 5, now);
    const dart = scheduleTeachingReview(word, "dart", 5, now);
    expect(hlr.weights).toBe("fixed-demo-v1");
    expect(dart.weights).toBe("fixed-demo-v1");
    expect(hlr.halfLife).toBeCloseTo(dart.halfLife!, 8); // flashcard d=0 ⇒ φ(0)=0
    expect(scheduleTeachingReview(word, "sm2", 5, now).weights).toBeNull();
  });
});
