import fs from "node:fs";
import path from "node:path";
import { isPaidAiApi, paidAiApiPaths } from "@/lib/paidAiPolicy";
import { callAI } from "@/lib/aiProvider";
import { callAICached } from "@/lib/callAICached";

jest.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, options: { status: number }) => ({ kind: "json", body, status: options.status }),
    next: () => ({ kind: "next" }),
    redirect: (url: URL) => ({ kind: "redirect", url: url.toString() }),
  },
}));
jest.mock("next-auth/jwt", () => ({ getToken: jest.fn(async () => null) }));

import { middleware } from "@/middleware";
import { getToken } from "next-auth/jwt";

const request = (path: string, method = "GET") => ({
  nextUrl: { pathname: path }, method, url: `https://example.test${path}`,
}) as any;

describe("no-paid teaching deployment policy", () => {
  const priorPaid = process.env.PAID_AI_DISABLED;
  const priorResearch = process.env.DART_RESEARCH_ENABLED;
  afterEach(() => {
    if (priorPaid === undefined) delete process.env.PAID_AI_DISABLED;
    else process.env.PAID_AI_DISABLED = priorPaid;
    if (priorResearch === undefined) delete process.env.DART_RESEARCH_ENABLED;
    else process.env.DART_RESEARCH_ENABLED = priorResearch;
    jest.clearAllMocks();
  });

  it("blocks declared AI routes but preserves ordinary teaching, auth, and progress APIs", () => {
    for (const route of paidAiApiPaths) expect(isPaidAiApi(route)).toBe(true);
    for (const route of ["/api/teaching-review", "/api/vocabulary", "/api/vocabulary-review", "/api/auth/session", "/api/auth/callback/credentials", "/api/user-progress", "/api/notifications"]) {
      expect(isPaidAiApi(route)).toBe(false);
    }
    expect(new Set(paidAiApiPaths).size).toBe(paidAiApiPaths.length);
  });

  it("keeps the manifest ahead of direct provider and AI-helper route additions", () => {
    const root = path.join(process.cwd(), "app", "api");
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.name === "route.ts" ? [path.join(dir, entry.name)] : []);
    const aiSignature = /\bcallAI\s*\(|\bgetOpenAI\s*\(|\bnew\s+OpenAI\b|api\.openai\.com|api\.groq\.com|api\.cohere\.(?:com|ai)|generativelanguage\.googleapis\.com|\/api\/(?:smart-chat|smart-image-search|ocr-extract)|from\s+["']@\/lib\/(?:aiProvider|openai|llmJudge|imagePromptGenerator|contextAnalyzer|flashcardExtractor|phraseExtractorAI|vocabularyExtractor|ingest|callAICached|contextTransferJudge|retrievalTaskGenerator)["']/;
    const discovered = walk(root).filter((file) => aiSignature.test(fs.readFileSync(file, "utf8")))
      .map((file) => "/api/" + path.relative(root, path.dirname(file)).replace(/\\/g, "/"));
    expect(discovered.filter((route) => !isPaidAiApi(route))).toEqual([]);
  });

  it("blocks direct and background AI calls before any provider request", async () => {
    process.env.PAID_AI_DISABLED = "true";
    const fetchMock = jest.fn();
    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;
    try {
      const blocked = await middleware(request("/api/ai-chat", "POST"));
      expect(blocked).toMatchObject({ kind: "json", status: 503 });
      expect(getToken).not.toHaveBeenCalled();
      await expect(callAI("test", { openaiKey: "synthetic-key" })).rejects.toThrow("PAID_AI_DISABLED");
      const injectedLlm = jest.fn();
      await expect(callAICached({ prompt: "test", keys: {} }, { llmCall: injectedLlm })).rejects.toThrow("PAID_AI_DISABLED");
      expect(injectedLlm).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("keeps the audited teaching core and ordinary AI behavior when switch is off", async () => {
    process.env.PAID_AI_DISABLED = "true";
    for (const route of ["/api/teaching-review", "/api/vocabulary", "/api/user-progress", "/api/auth/session"]) {
      expect(await middleware(request(route))).toMatchObject({ kind: "next" });
    }
    process.env.PAID_AI_DISABLED = "false";
    expect(await middleware(request("/api/ai-chat", "POST"))).toMatchObject({ kind: "next" });
    const originalFetch = global.fetch;
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "synthetic answer" } }] }) }));
    global.fetch = fetchMock as any;
    try {
      const result = await callAI("test", { openaiKey: "synthetic-key" }, { preferProvider: "openai" });
      expect(result.success).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it.each(["/dashboard-new", "/dashboard-new/chat", "/dashboard-new/teaching-review", "/dashboard-new/dart-lab"])
  ("redirects guests and admits authenticated teaching users for %s", async (route) => {
    const tokenMock = getToken as jest.Mock;
    tokenMock.mockResolvedValueOnce(null);
    expect(await middleware(request(route))).toMatchObject({
      kind: "redirect", url: `https://example.test/auth/login`,
    });
    tokenMock.mockResolvedValueOnce({ role: "user" });
    expect(await middleware(request(route))).toMatchObject({ kind: "next" });
  });

  it("keeps research routes closed independently of the paid AI switch", async () => {
    process.env.PAID_AI_DISABLED = "true";
    delete process.env.DART_RESEARCH_ENABLED;
    expect(await middleware(request("/api/dart/review", "POST"))).toMatchObject({ kind: "json", status: 404 });
    expect(await middleware(request("/api/retrieval-task/generate", "POST"))).toMatchObject({ kind: "json", status: 404 });
    expect(await middleware(request("/api/context-transfer/judge", "POST"))).toMatchObject({ kind: "json", status: 404 });
    expect(await middleware(request("/dashboard-new/study"))).toMatchObject({ kind: "json", status: 404 });
    expect(await middleware(request("/api/admin/research/overview"))).toMatchObject({ kind: "json", status: 404 });
    expect(await middleware(request("/api/admin/research/judge", "POST"))).toMatchObject({ kind: "json", status: 404 });
    expect(getToken).not.toHaveBeenCalled();
  });

  it.each(["/api/admin/research/overview", "/api/admin/research/judge"])("requires admin before %s handler can run", async (route) => {
    delete process.env.PAID_AI_DISABLED;
    process.env.DART_RESEARCH_ENABLED = "true";
    const tokenMock = getToken as jest.Mock;
    const researchHandler = jest.fn(); // represents overview DB read or judge LLM call
    const dispatch = async () => {
      const gate = await middleware(request(route));
      if ((gate as any).kind === "next") researchHandler();
      return gate;
    };
    tokenMock.mockResolvedValueOnce(null);
    expect(await dispatch()).toMatchObject({ kind: "json", status: 401 });
    tokenMock.mockResolvedValueOnce({ role: "user" });
    expect(await dispatch()).toMatchObject({ kind: "json", status: 403 });
    expect(researchHandler).not.toHaveBeenCalled();
    tokenMock.mockResolvedValueOnce({ role: "admin" });
    expect(await dispatch()).toMatchObject({ kind: "next" });
    expect(researchHandler).toHaveBeenCalledTimes(1);
    expect(tokenMock).toHaveBeenCalledTimes(3);
  });

  it("blocks OCR backend and image-search test proxies in no-paid mode", async () => {
    process.env.PAID_AI_DISABLED = "true";
    for (const route of ["/api/ocr-extract", "/api/test-image-search"]) {
      expect(await middleware(request(route, "POST"))).toMatchObject({ kind: "json", status: 503 });
    }
  });
});
