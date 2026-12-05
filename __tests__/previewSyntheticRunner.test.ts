const { validatePreviewUrl, validatePreviewShareUrl, validateTeachingQaRules, exerciseTeachingReview,
  bootstrapProtection, makeSession, runWithCleanup } = require("@/scripts/run-preview-synthetic-qa.cjs");

describe("Preview synthetic QA runner", () => {
  const teachingRules = { selectionRuleVersion: "synthetic-qa-select-1",
    presentationRuleVersion: "synthetic-qa-present-1", items: [
      { wordId: "111111111111111111111111", senseId: "synthetic-qa-a", senseText: "test only",
        contextId: "synthetic-qa-context-a", contextText: "Synthetic example.", promptVersion: "synthetic-qa-prompt-1",
        taskFormat: 0, medium: "text" },
      { wordId: "222222222222222222222222", senseId: "synthetic-qa-b", senseText: "test only",
        contextId: "synthetic-qa-context-b", contextText: "Synthetic example.", promptVersion: "synthetic-qa-prompt-1",
        taskFormat: 1, medium: "text_audio" },
    ] };

  it("requires exactly two uniquely pinned synthetic teaching rules", () => {
    expect(validateTeachingQaRules(undefined)).toBeNull();
    expect(validateTeachingQaRules(JSON.stringify(teachingRules))).toEqual(teachingRules);
    for (const altered of [
      { ...teachingRules, selectionRuleVersion: "production-rule" },
      { ...teachingRules, items: teachingRules.items.slice(0, 1) },
      { ...teachingRules, items: [teachingRules.items[0], { ...teachingRules.items[1], wordId: teachingRules.items[0].wordId }] },
      { ...teachingRules, items: [teachingRules.items[0], { ...teachingRules.items[1], senseId: "real-sense" }] },
    ]) expect(() => validateTeachingQaRules(JSON.stringify(altered))).toThrow();
  });

  it("checks one issued receipt, owner isolation, answer, and 409 replay", async () => {
    const receiptId = "333333333333333333333333";
    const owner = { json: jest.fn().mockResolvedValueOnce({ status: 200, body: {
      mode: "preview-three-decisions-test-only", words: [{ id: teachingRules.items[0].wordId,
        receiptId, selectedContent: { senseId: teachingRules.items[0].senseId },
        ruleVersions: { selection: teachingRules.selectionRuleVersion, presentation: teachingRules.presentationRuleVersion } }],
    } }).mockResolvedValueOnce({ status: 200, body: { success: true, retrievalType: 0 } })
      .mockResolvedValueOnce({ status: 409, body: { success: false } }) };
    const other = { json: jest.fn().mockResolvedValue({ status: 409, body: { success: false } }) };
    await expect(exerciseTeachingReview(owner, other, teachingRules.items[0].wordId,
      teachingRules.items[0], teachingRules)).resolves.toBe(receiptId);
    expect(owner.json).toHaveBeenCalledTimes(3);
    expect(other.json).toHaveBeenCalledTimes(1);
    expect(JSON.parse(owner.json.mock.calls[1][1].body)).toMatchObject({ receiptId, quality: 3,
      vocabularyId: teachingRules.items[0].wordId });
  });

  it("fails QA if a changed server rule rejects the issued receipt", async () => {
    const receiptId = "333333333333333333333333";
    const owner = { json: jest.fn().mockResolvedValueOnce({ status: 200, body: {
      mode: "preview-three-decisions-test-only", words: [{ id: teachingRules.items[0].wordId,
        receiptId, selectedContent: { senseId: teachingRules.items[0].senseId },
        ruleVersions: { selection: teachingRules.selectionRuleVersion, presentation: teachingRules.presentationRuleVersion } }],
    } }).mockResolvedValueOnce({ status: 409, body: { message: "Teacher rules changed; reload the card" } }) };
    const other = { json: jest.fn().mockResolvedValue({ status: 409, body: {} }) };
    await expect(exerciseTeachingReview(owner, other, teachingRules.items[0].wordId,
      teachingRules.items[0], teachingRules)).rejects.toThrow("Unexpected Preview response");
    expect(owner.json).toHaveBeenCalledTimes(2);
  });
  it("pins an exact non-production HTTPS deployment origin", () => {
    const env = { QA_PREVIEW_URL: "https://voichat1012-qa123.vercel.app/",
      EXPECTED_PREVIEW_HOST: "voichat1012-qa123.vercel.app" };
    expect(validatePreviewUrl(env)).toBe("https://voichat1012-qa123.vercel.app");
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "https://voichat1012.vercel.app/" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "http://voichat1012-qa123.vercel.app/" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, EXPECTED_PREVIEW_HOST: "other.vercel.app" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "https://voichat1012-qa123.vercel.app/api" })).toThrow();
  });

  it("accepts only one _vercel_share token on the exact Preview host", () => {
    const base = "https://voichat1012-qa123.vercel.app";
    const env = { EXPECTED_PREVIEW_HOST: "voichat1012-qa123.vercel.app",
      QA_PREVIEW_SHARE_URL: `${base}/?_vercel_share=synthetic-token` };
    expect(validatePreviewShareUrl(env, base)).toBe("/?_vercel_share=synthetic-token");
    expect(validatePreviewShareUrl({ ...env, QA_PREVIEW_SHARE_URL: undefined }, base)).toBeNull();
    for (const value of [
      "http://voichat1012-qa123.vercel.app/?_vercel_share=x",
      "https://voichat1012.vercel.app/?_vercel_share=x",
      "https://voichat1012-qa123.vercel.app:443/?_vercel_share=x",
      "https://user:pass@voichat1012-qa123.vercel.app/?_vercel_share=x",
      `${base}/other?_vercel_share=x`, `${base}/?_vercel_share=x#fragment`,
      `${base}/?_vercel_share=x&extra=y`, `${base}/?_vercel_share=x&_vercel_share=y`,
      `${base}/?wrong=x`, `${base}/?_vercel_share=`,
    ]) {
      expect(() => validatePreviewShareUrl({ ...env, QA_PREVIEW_SHARE_URL: value }, base)).toThrow();
    }
  });

  it("bootstraps once and carries the protection cookie into independent sessions", async () => {
    const base = "https://voichat1012-qa123.vercel.app";
    const fetchImpl = jest.fn(async (url: string, init: any) => {
      if (url.includes("_vercel_share=")) return new Response(null, { status: 302,
        headers: { "Set-Cookie": "_vercel_jwt=synthetic-cookie; HttpOnly; Secure", Location: "/" } });
      expect(init.headers.get("Cookie")).toContain("_vercel_jwt=synthetic-cookie");
      return Response.json({ csrfToken: "synthetic-csrf" });
    });
    const cookies = await bootstrapProtection(base, "/?_vercel_share=synthetic-token", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const first = makeSession(base, fetchImpl, cookies);
    const second = makeSession(base, fetchImpl, cookies);
    cookies.clear();
    await first.json("/api/auth/csrf");
    await second.json("/api/auth/csrf");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    first.clear(); second.clear();
  });

  it("rejects a cross-origin protection redirect before any login", async () => {
    const fetchImpl = jest.fn(async () => new Response(null, { status: 302,
      headers: { Location: "https://voichat1012.vercel.app/", "Set-Cookie": "_vercel_jwt=x" } }));
    await expect(bootstrapProtection("https://voichat1012-qa123.vercel.app", "/?_vercel_share=x", fetchImpl))
      .rejects.toThrow("Cross-origin redirect blocked");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("attempts dry-run then confirmed cleanup even when QA throws", async () => {
    const calls: boolean[] = [];
    const cleanupFn = jest.fn(async (_db: unknown, _identities: unknown, execute: boolean, _nonce: string, options: any) => {
      expect(options).toEqual({ allowPartial: true });
      calls.push(execute);
      return { remainingAccounts: 0, remainingCounts: { vocabulary: 0, vocabularies: 0 } };
    });
    const result = await runWithCleanup({ db: {}, identities: [], nonce: "a1b2c3d4",
      qa: async () => { throw new Error("secret-bearing network error must not escape"); }, cleanupFn });
    expect(result).toMatchObject({ qaPassed: false, cleanupStatus: "database_cleared" });
    expect(calls).toEqual([false, true]);
  });

  it("does not claim cleanup if the scope guard rejects dry-run", async () => {
    const cleanupFn = jest.fn(async () => { throw new Error("unsafe scope"); });
    const result = await runWithCleanup({ db: {}, identities: [], nonce: "a1b2c3d4",
      qa: async () => [], cleanupFn });
    expect(result).toMatchObject({ qaPassed: true, cleanupStatus: "failed_retry_cleanup_with_nonce" });
    expect(cleanupFn).toHaveBeenCalledTimes(1);
  });
});
