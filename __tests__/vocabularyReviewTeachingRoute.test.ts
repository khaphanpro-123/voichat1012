jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn() }));
jest.mock("@/lib/previewAccountGuard", () => ({ hasActivePreviewAccount: jest.fn(async () => true) }));
jest.mock("@/app/models/Vocabulary", () => ({
  __esModule: true, default: { findOne: jest.fn(), find: jest.fn() },
}));
jest.mock("@/app/models/ReviewLog", () => ({
  __esModule: true, default: { create: jest.fn() },
}));
jest.mock("@/lib/spacedRepetition", () => ({
  calculateNextReview: jest.fn(() => ({ easeFactor: 2.5, interval: 2, repetitions: 1, nextReviewDate: new Date() })),
  calculateNextReviewDart: jest.fn(), shouldPromoteToLearned: jest.fn(() => false),
}));

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { connectDB } from "@/lib/db";
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";
import Vocabulary from "@/app/models/Vocabulary";
import ReviewLog from "@/app/models/ReviewLog";
import { calculateNextReviewDart } from "@/lib/spacedRepetition";
import { GET, POST } from "@/app/api/vocabulary-review/route";

const id = "0123456789abcdef01234567";
const owner = "abcdef0123456789abcdef01";
const sessionMock = getServerSession as jest.Mock;
const model = Vocabulary as any;
const req = (body: any) => new NextRequest("https://example.test/api/vocabulary-review", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("ordinary teaching vocabulary review ownership", () => {
  let vocabulary: any;
  let query: any;
  beforeEach(() => {
    jest.clearAllMocks();
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(true);
    sessionMock.mockResolvedValue({ user: { id: owner } });
    vocabulary = { _id: id, userId: owner, scheduler: "dart", timesReviewed: 1,
      timesCorrect: 1, timesIncorrect: 0, save: jest.fn() };
    model.findOne.mockResolvedValue(vocabulary);
    model.find.mockImplementation((filter: any) => {
      query = filter;
      return { sort: () => ({ limit: () => ({ lean: async () => [] }) }) };
    });
  });

  it.each(["GET", "POST"])("requires a server session for %s before DB access", async (method) => {
    sessionMock.mockResolvedValue(null);
    const response = method === "POST" ? await POST(req({ vocabularyId: id, quality: 4 }))
      : await GET(new NextRequest("https://example.test/api/vocabulary-review?userId=victim"));
    expect(response.status).toBe(401);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("rejects a deleted Preview account before reading or writing vocabulary", async () => {
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(false);
    expect((await GET(new NextRequest("https://example.test/api/vocabulary-review"))).status).toBe(401);
    expect((await POST(req({ vocabularyId: id, quality: 4 }))).status).toBe(401);
    expect(connectDB).not.toHaveBeenCalled();
    expect(model.findOne).not.toHaveBeenCalled();
    expect(model.find).not.toHaveBeenCalled();
  });

  it("rejects malformed session identity before account and model access", async () => {
    sessionMock.mockResolvedValue({ user: { id: "session-owner" } });
    expect((await GET(new NextRequest("https://example.test/api/vocabulary-review"))).status).toBe(401);
    expect(hasActivePreviewAccount).not.toHaveBeenCalled();
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("uses session ownership even when POST claims another user; records only normal progress", async () => {
    const response = await POST(req({ vocabularyId: id, quality: 4, userId: "victim", retrievalType: 3 }));
    expect(response.status).toBe(200);
    expect(model.findOne).toHaveBeenCalledWith({ _id: id, userId: owner });
    expect(vocabulary.scheduler).toBe("sm2");
    expect(vocabulary.timesReviewed).toBe(2);
    expect(vocabulary.save).toHaveBeenCalledTimes(1);
    expect(ReviewLog.create).not.toHaveBeenCalled();
    expect(calculateNextReviewDart).not.toHaveBeenCalled();
  });

  it("does not read another user's word when the owner lookup misses", async () => {
    model.findOne.mockResolvedValue(null);
    const response = await POST(req({ vocabularyId: id, quality: 4, userId: "victim" }));
    expect(response.status).toBe(404);
    expect(vocabulary.save).not.toHaveBeenCalled();
  });

  it.each(["dart", "carts", "unknown", null])("rejects a client-selected research scheduler %s", async (scheduler) => {
    expect((await POST(req({ vocabularyId: id, quality: 4, scheduler }))).status).toBe(400);
    expect(connectDB).not.toHaveBeenCalled();
    expect(ReviewLog.create).not.toHaveBeenCalled();
  });

  it.each(["4", 2.5, -1, 6, null])("rejects invalid quality %s", async (quality) => {
    expect((await POST(req({ vocabularyId: id, quality }))).status).toBe(400);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("rejects malformed vocabulary ids", async () => {
    expect((await POST(req({ vocabularyId: { $ne: null }, quality: 4 }))).status).toBe(400);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON", async () => {
    expect((await POST(new NextRequest("https://example.test/api/vocabulary-review", { method: "POST", body: "{" }))).status).toBe(400);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("ignores GET userId and includes new words without an accidental due-only intersection", async () => {
    const response = await GET(new NextRequest("https://example.test/api/vocabulary-review?userId=victim&includeNew=true"));
    expect(response.status).toBe(200);
    expect(query.userId).toBe(owner);
    expect(query).not.toHaveProperty("nextReviewDate");
    expect(query.$or[1]).toEqual({ timesReviewed: 0 });
  });

  it.each(["0", "101", "-2", "1.5", "Infinity", "abc"])("rejects invalid limit %s", async (limit) => {
    expect((await GET(new NextRequest(`https://example.test/api/vocabulary-review?limit=${limit}`))).status).toBe(400);
    expect(connectDB).not.toHaveBeenCalled();
  });
});
