const { validatePreviewUrl, runWithCleanup } = require("@/scripts/run-preview-synthetic-qa.cjs");

describe("Preview synthetic QA runner", () => {
  it("pins an exact non-production HTTPS deployment origin", () => {
    const env = { QA_PREVIEW_URL: "https://voichat1012-qa123.vercel.app/",
      EXPECTED_PREVIEW_HOST: "voichat1012-qa123.vercel.app" };
    expect(validatePreviewUrl(env)).toBe("https://voichat1012-qa123.vercel.app");
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "https://voichat1012.vercel.app/" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "http://voichat1012-qa123.vercel.app/" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, EXPECTED_PREVIEW_HOST: "other.vercel.app" })).toThrow();
    expect(() => validatePreviewUrl({ ...env, QA_PREVIEW_URL: "https://voichat1012-qa123.vercel.app/api" })).toThrow();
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
