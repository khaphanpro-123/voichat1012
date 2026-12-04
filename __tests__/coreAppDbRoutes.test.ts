jest.mock("next-auth", () => ({ getServerSession: jest.fn(async () => ({ user: { id: "0123456789abcdef01234567" } })) }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: jest.fn(), getAppDbName: () => process.env.MONGO_DB ?? "viettalk" }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn(async () => {}) }));
jest.mock("@/lib/api-cache", () => ({ __esModule: true, default: { get: jest.fn(() => null), set: jest.fn(), invalidate: jest.fn() } }));
jest.mock("@/lib/rate-limit", () => ({ rateLimit: jest.fn(() => ({ allowed: true })) }));
jest.mock("@/lib/queue", () => ({ taskQueue: { fireAndForget: jest.fn() }, TASK_TYPES: { TRACK_PROGRESS: "track" } }));
jest.mock("@/lib/workers", () => ({}));
jest.mock("@/lib/previewAccountGuard", () => ({ hasActivePreviewAccount: jest.fn(async () => true) }));
jest.mock("@/app/models/UserProgress", () => ({ __esModule: true, default: { findOne: jest.fn(() => ({ lean: async () => ({ totalXp: 0, activities: {} }) })) } }));
jest.mock("@/app/models/LearningSession", () => ({ __esModule: true, default: { countDocuments: jest.fn(async () => 0) } }));

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import getClientPromise from "@/lib/mongodb";
import { connectDB } from "@/lib/db";
import apiCache from "@/lib/api-cache";
import { taskQueue } from "@/lib/queue";
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";
import { GET as getVocabulary, POST as saveVocabulary, DELETE as deleteVocabulary } from "@/app/api/vocabulary/route";
import { GET as getProgress, POST as postProgress, PUT as putProgress } from "@/app/api/user-progress/route";

const owner = "0123456789abcdef01234567";
const other = "abcdef0123456789abcdef01";
const findOne = jest.fn(async () => null);
const insertOne = jest.fn(async () => ({ insertedId: other }));
const deleteOne = jest.fn(async () => ({ deletedCount: 1 }));
const db = jest.fn(() => ({ collection: () => ({
  find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }),
  countDocuments: async () => 0,
  findOne, insertOne, deleteOne,
}) }));
const jsonRequest = (method: "POST" | "PUT", path: string, body: unknown) => new NextRequest(`https://example.test${path}`, {
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("core teaching routes share the selected app database", () => {
  const original = process.env.MONGO_DB;
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: owner } });
    (getClientPromise as jest.Mock).mockResolvedValue({ db });
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(true);
  });
  afterAll(() => {
    if (original === undefined) delete process.env.MONGO_DB;
    else process.env.MONGO_DB = original;
  });

  it.each([undefined, "classroom_preview"])("uses %s for vocabulary and progress", async (name) => {
    if (name === undefined) delete process.env.MONGO_DB;
    else process.env.MONGO_DB = name;
    const expected = name ?? "viettalk";
    expect((await getVocabulary(new NextRequest("https://example.test/api/vocabulary"))).status).toBe(200);
    expect((await getProgress(new NextRequest("https://example.test/api/user-progress?userId=0123456789abcdef01234567"))).status).toBe(200);
    expect(db).toHaveBeenCalledWith(expected);
    expect((db.mock.calls as unknown as Array<[string]>).every((call) => call[0] === expected)).toBe(true);
  });

  it("rejects guests and malformed session IDs before database, cache, or queue", async () => {
    for (const session of [null, { user: { id: "bad" } }]) {
      (getServerSession as jest.Mock).mockResolvedValue(session);
      expect((await getProgress(new NextRequest("https://example.test/api/user-progress"))).status).toBe(401);
      expect((await postProgress(jsonRequest("POST", "/api/user-progress", { activity: "vocabularyLearned" }))).status).toBe(401);
      expect((await putProgress(jsonRequest("PUT", "/api/user-progress", { mistake: "test" }))).status).toBe(401);
    }
    expect(connectDB).not.toHaveBeenCalled();
    expect(getClientPromise).not.toHaveBeenCalled();
    expect(apiCache.get).not.toHaveBeenCalled();
    expect(taskQueue.fireAndForget).not.toHaveBeenCalled();
  });

  it("rejects a revoked Preview account before cache, database, or queue", async () => {
    (hasActivePreviewAccount as jest.Mock).mockResolvedValue(false);
    expect((await getVocabulary(new NextRequest("https://example.test/api/vocabulary"))).status).toBe(401);
    expect((await saveVocabulary(jsonRequest("POST", "/api/vocabulary", { word: "book" }))).status).toBe(401);
    expect((await getProgress(new NextRequest("https://example.test/api/user-progress"))).status).toBe(401);
    expect((await postProgress(jsonRequest("POST", "/api/user-progress", { activity: "vocabularyLearned" }))).status).toBe(401);
    expect((await putProgress(jsonRequest("PUT", "/api/user-progress", { mistake: "test" }))).status).toBe(401);
    expect(getClientPromise).not.toHaveBeenCalled();
    expect(apiCache.get).not.toHaveBeenCalled();
    expect(taskQueue.fireAndForget).not.toHaveBeenCalled();
  });

  it("rejects other-user read and writes before database, cache, or queue", async () => {
    expect((await getProgress(new NextRequest(`https://example.test/api/user-progress?userId=${other}`))).status).toBe(403);
    expect((await postProgress(jsonRequest("POST", "/api/user-progress", { userId: other, activity: "vocabularyLearned" }))).status).toBe(403);
    expect((await putProgress(jsonRequest("PUT", "/api/user-progress", { userId: other, mistake: "test" }))).status).toBe(403);
    expect(connectDB).not.toHaveBeenCalled();
    expect(getClientPromise).not.toHaveBeenCalled();
    expect(apiCache.get).not.toHaveBeenCalled();
    expect(taskQueue.fireAndForget).not.toHaveBeenCalled();
  });

  it("allows the session owner with or without a matching legacy userId", async () => {
    expect((await getProgress(new NextRequest("https://example.test/api/user-progress"))).status).toBe(200);
    expect((await getProgress(new NextRequest(`https://example.test/api/user-progress?userId=${owner}`))).status).toBe(200);
    expect((await postProgress(jsonRequest("POST", "/api/user-progress", { userId: owner, activity: "vocabularyLearned" }))).status).toBe(200);
    expect((await putProgress(jsonRequest("PUT", "/api/user-progress", { mistake: "test" }))).status).toBe(200);
    expect(taskQueue.fireAndForget).toHaveBeenCalledWith("track", expect.objectContaining({ userId: owner }));
    expect((taskQueue.fireAndForget as jest.Mock).mock.calls.every((call) => call[1].userId === owner)).toBe(true);
  });

  it("invalidates database-qualified vocabulary and progress cache on save and delete", async () => {
    process.env.MONGO_DB = "classroom_preview";
    expect((await saveVocabulary(jsonRequest("POST", "/api/vocabulary", { word: "book" }))).status).toBe(200);
    expect((await deleteVocabulary(new NextRequest(`https://example.test/api/vocabulary?id=${other}`, { method: "DELETE" }))).status).toBe(200);
    expect(apiCache.invalidate).toHaveBeenCalledWith(`vocab:classroom_preview:${owner}:`);
    expect(apiCache.invalidate).toHaveBeenCalledWith(`progress:classroom_preview:${owner}`);
    expect((apiCache.invalidate as jest.Mock).mock.calls.every((call) => !call[0].includes(other))).toBe(true);
  });
});
