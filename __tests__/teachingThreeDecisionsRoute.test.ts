jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: jest.fn(), getAppDbName: () => "classroom_preview" }));
jest.mock("@/lib/previewAccountGuard", () => ({ hasActivePreviewAccount: jest.fn(async () => true) }));
jest.mock("@/lib/teachingDecisionFlow", () => ({
  issueTeachingDecisions: jest.fn(), completeTeachingDecision: jest.fn(),
  TeachingDecisionConflict: class TeachingDecisionConflict extends Error {},
}));

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import getClientPromise from "@/lib/mongodb";
import { issueTeachingDecisions, completeTeachingDecision } from "@/lib/teachingDecisionFlow";
import { GET, POST } from "@/app/api/teaching-review/route";

const owner = "0123456789abcdef01234567";
const wordId = "abcdef0123456789abcdef01";
const receiptId = "111111111111111111111111";
const db = jest.fn(() => ({}));
const config = JSON.stringify({ timingRuleVersion: "timing-v1", algorithm: "dart",
  selectionRuleVersion: "selection-v1", presentationRuleVersion: "presentation-v1",
  items: [{ wordId, senseId: "sense-1", senseText: "sách", contextId: "context-1",
    contextText: "I read a book.", promptVersion: "prompt-v1", taskFormat: 1, medium: "text" }] });

describe("Preview-only three-decision route gate", () => {
  const priorPreview = process.env.VERCEL_ENV;
  const priorFlag = process.env.TEACHING_THREE_DECISIONS_ENABLED;
  const priorConfig = process.env.TEACHING_DECISION_RULES_JSON;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.VERCEL_ENV = "preview";
    process.env.TEACHING_THREE_DECISIONS_ENABLED = "true";
    process.env.TEACHING_DECISION_RULES_JSON = config;
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: owner } });
    (getClientPromise as jest.Mock).mockResolvedValue({ db });
    (issueTeachingDecisions as jest.Mock).mockResolvedValue({ words: [{ id: wordId, receiptId }], diagnostics: [] });
    (completeTeachingDecision as jest.Mock).mockResolvedValue({ success: true });
  });
  afterAll(() => {
    for (const [name, value] of [["VERCEL_ENV", priorPreview],
      ["TEACHING_THREE_DECISIONS_ENABLED", priorFlag], ["TEACHING_DECISION_RULES_JSON", priorConfig]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });

  it("rejects unauthenticated GET before any decision or DB read", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    expect((await GET(new NextRequest("https://example.test/api/teaching-review"))).status).toBe(401);
    expect(getClientPromise).not.toHaveBeenCalled();
    expect(issueTeachingDecisions).not.toHaveBeenCalled();
  });

  it("fails closed on missing teacher config before any DB write", async () => {
    delete process.env.TEACHING_DECISION_RULES_JSON;
    expect((await GET(new NextRequest("https://example.test/api/teaching-review"))).status).toBe(503);
    expect(getClientPromise).not.toHaveBeenCalled();
  });

  it("issues configured decisions and requires a receipt to save", async () => {
    const get = await GET(new NextRequest("https://example.test/api/teaching-review?algorithm=hlr"));
    expect(get.status).toBe(200);
    expect((await get.json()).mode).toBe("preview-three-decisions-test-only");
    expect(issueTeachingDecisions).toHaveBeenCalledWith({}, owner, "dart",
      expect.objectContaining({ timingRuleVersion: "timing-v1", algorithm: "dart", items: expect.any(Array) }));
    const post = (body: unknown) => new NextRequest("https://example.test/api/teaching-review", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    expect((await POST(post({ vocabularyId: wordId, quality: 4, algorithm: "dart" }))).status).toBe(400);
    expect(completeTeachingDecision).not.toHaveBeenCalled();
    expect((await POST(post({ vocabularyId: wordId, receiptId, quality: 4, algorithm: "hlr" }))).status).toBe(409);
    expect(completeTeachingDecision).not.toHaveBeenCalled();
    expect((await POST(post({ vocabularyId: wordId, receiptId, quality: 4, algorithm: "dart", audioPlayed: false }))).status).toBe(200);
    expect(completeTeachingDecision).toHaveBeenCalledWith({ db }, {}, owner, wordId, receiptId, "dart", 4, false,
      expect.objectContaining({ items: expect.any(Array) }));
    delete process.env.TEACHING_DECISION_RULES_JSON;
    expect((await POST(post({ vocabularyId: wordId, receiptId, quality: 4, algorithm: "dart" }))).status).toBe(503);
  });
});
