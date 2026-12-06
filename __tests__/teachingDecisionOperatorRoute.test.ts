jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));

import { getServerSession } from "next-auth";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/teaching-decisions/config/route";

const validConfig = {
  timingRuleVersion: "synthetic-qa-timing-1", algorithm: "dart",
  selectionRuleVersion: "synthetic-qa-selection-1",
  presentationRuleVersion: "synthetic-qa-presentation-1",
  items: [{ wordId: "111111111111111111111111", senseId: "synthetic-qa-a",
    senseText: "synthetic test only", contextId: "synthetic-qa-context-a",
    contextText: "Synthetic example.", promptVersion: "synthetic-qa-prompt-a",
    taskFormat: 0, medium: "text" }],
};

const request = (config: unknown) => new NextRequest("https://preview.example/api/admin/teaching-decisions/config", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ config }),
});

describe("Preview synthetic teaching decision operator", () => {
  const oldEnv = { preview: process.env.VERCEL_ENV, flag: process.env.TEACHING_THREE_DECISIONS_ENABLED };
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.VERCEL_ENV = "preview";
    process.env.TEACHING_THREE_DECISIONS_ENABLED = "true";
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: "synthetic-admin", role: "admin" } });
  });
  afterAll(() => {
    if (oldEnv.preview === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = oldEnv.preview;
    if (oldEnv.flag === undefined) delete process.env.TEACHING_THREE_DECISIONS_ENABLED;
    else process.env.TEACHING_THREE_DECISIONS_ENABLED = oldEnv.flag;
  });

  it("fails closed outside Preview before reading auth or input", async () => {
    process.env.VERCEL_ENV = "production";
    expect((await POST(request(validConfig))).status).toBe(404);
    expect(getServerSession).not.toHaveBeenCalled();
    process.env.VERCEL_ENV = "preview";
    process.env.TEACHING_THREE_DECISIONS_ENABLED = "false";
    expect((await POST(request(validConfig))).status).toBe(404);
    expect(getServerSession).not.toHaveBeenCalled();
  });

  it("requires an authenticated admin session", async () => {
    (getServerSession as jest.Mock).mockResolvedValueOnce(null);
    expect((await POST(request(validConfig))).status).toBe(401);
    (getServerSession as jest.Mock).mockResolvedValueOnce({ user: { role: "user" } });
    expect((await POST(request(validConfig))).status).toBe(403);
  });

  it("returns only canonical validated JSON and never persists it", async () => {
    const response = await POST(request({ ...validConfig, secret: "must-not-reflect",
      items: [{ ...validConfig.items[0], privateToken: "must-not-reflect" }] }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(body).toMatchObject({ success: true, mode: "preview-synthetic-config-only",
      variableName: "TEACHING_DECISION_RULES_JSON", persisted: false });
    expect(body.json).toBe(JSON.stringify(validConfig));
    expect(JSON.stringify(body)).not.toContain("must-not-reflect");
  });

  it("rejects non-synthetic labels, malformed fields, and more than two items", async () => {
    for (const config of [
      { ...validConfig, timingRuleVersion: "timing-v1" },
      { ...validConfig, items: [{ ...validConfig.items[0], wordId: "bad" }] },
      { ...validConfig, items: [validConfig.items[0],
        { ...validConfig.items[0], wordId: "222222222222222222222222", senseId: "synthetic-qa-b" },
        { ...validConfig.items[0], wordId: "333333333333333333333333", senseId: "synthetic-qa-c" }] },
    ]) expect((await POST(request(config))).status).toBe(400);
  });
});
