jest.mock("next-auth", () => ({ getServerSession: jest.fn(async () => ({ user: { id: "0123456789abcdef01234567" } })) }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: jest.fn(), getAppDbName: () => process.env.MONGO_DB ?? "viettalk" }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn(async () => {}) }));
jest.mock("@/lib/api-cache", () => ({ __esModule: true, default: { get: jest.fn(() => null), set: jest.fn() } }));
jest.mock("@/lib/rate-limit", () => ({ rateLimit: jest.fn(() => ({ allowed: true })) }));
jest.mock("@/lib/queue", () => ({ taskQueue: { fireAndForget: jest.fn() }, TASK_TYPES: { TRACK_PROGRESS: "track" } }));
jest.mock("@/lib/workers", () => ({}));
jest.mock("@/app/models/UserProgress", () => ({ __esModule: true, default: { findOne: jest.fn(() => ({ lean: async () => ({ totalXp: 0, activities: {} }) })) } }));
jest.mock("@/app/models/LearningSession", () => ({ __esModule: true, default: { countDocuments: jest.fn(async () => 0) } }));

import { NextRequest } from "next/server";
import getClientPromise from "@/lib/mongodb";
import { GET as getVocabulary } from "@/app/api/vocabulary/route";
import { GET as getProgress } from "@/app/api/user-progress/route";

const db = jest.fn(() => ({ collection: () => ({
  find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }),
  countDocuments: async () => 0,
}) }));

describe("core teaching routes share the selected app database", () => {
  const original = process.env.MONGO_DB;
  beforeEach(() => {
    jest.clearAllMocks();
    (getClientPromise as jest.Mock).mockResolvedValue({ db });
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
    expect(db.mock.calls.every((call) => call[0] === expected)).toBe(true);
  });
});
