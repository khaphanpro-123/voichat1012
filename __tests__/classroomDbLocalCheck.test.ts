const { startLocalDiagnostic } = require("../scripts/check-classroom-db-local.cjs");

describe("one-time loopback DB form (mock DB only)", () => {
  let local: any;
  let check: jest.Mock;
  beforeEach(async () => {
    check = jest.fn(async () => ({ ping: true, collectionAccess: true, collectionCount: 1,
      secret: "should-not-appear", uri: "should-not-appear" }));
    local = await startLocalDiagnostic({ MongoClient: jest.fn(), check });
  });
  afterEach(() => local.stop());
  async function form() {
    const response = await fetch(local.url);
    const text = await response.text();
    return { response, csrf: text.match(/name="csrf" value="([a-f0-9]+)"/)![1] };
  }
  function post(csrf: string, origin = local.url.slice(0, -1)) {
    return fetch(`${local.url}check`, { method: "POST",
      headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf, password: "synthetic-password" }) });
  }

  it("binds only loopback, serves no-store protected form", async () => {
    const { response } = await form();
    expect(local.server.address().address).toBe("127.0.0.1");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(check).not.toHaveBeenCalled();
  });

  it("rejects cross-origin and invalid CSRF before DB use", async () => {
    const { csrf } = await form();
    expect((await post(csrf, "https://external.invalid")).status).toBe(403);
    expect((await post(csrf, "null")).status).toBe(403);
    expect((await fetch(`${local.url}check`, { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf, password: "synthetic-password" }) })).status).toBe(403);
    expect((await post("0".repeat(64))).status).toBe(403);
    expect(check).not.toHaveBeenCalled();
  });

  it("uses pinned configuration once and only returns status metadata", async () => {
    const { csrf } = await form();
    const response = await post(csrf);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, database: "classroom_preview",
      ping: true, collectionAccess: true, collectionCount: 1, diagnosticReadOnly: true });
    expect(check).toHaveBeenCalledWith({ host: "classroomtest.3otlrtx.mongodb.net",
      username: "PHANVANKHA", password: "synthetic-password" }, expect.anything());
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("accepts native same-origin form navigation headers without weakening Origin validation", async () => {
    const { csrf } = await form();
    const origin = local.url.slice(0, -1);
    const response = await fetch(`${local.url}check`, { method: "POST", headers: {
      Origin: origin, Referer: local.url, "Sec-Fetch-Site": "same-origin",
      "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document",
      "Content-Type": "application/x-www-form-urlencoded",
    }, body: new URLSearchParams({ csrf, password: "synthetic-password" }) });
    expect(response.status).toBe(200);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("does not return a driver's secret-bearing exception", async () => {
    check.mockRejectedValue(new Error("synthetic-password mongodb+srv://private-uri"));
    const { csrf } = await form();
    const response = await post(csrf);
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(text).not.toMatch(/synthetic-password|mongodb|private-uri/);
  });

  it("does not report success when either read-only diagnostic failed", async () => {
    check.mockResolvedValue({ ping: true, collectionAccess: false, collectionCount: 0 });
    const { csrf } = await form();
    const response = await post(csrf);
    expect(response.status).toBe(400);
    expect((await response.json()).success).toBe(false);
  });
});
