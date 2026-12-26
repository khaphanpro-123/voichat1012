import { NextRequest } from "next/server";
jest.mock("next-auth/jwt", () => ({ getToken: jest.fn() }));
jest.mock("@/lib/materialApprovalStore", () => ({ materialReviewModel: jest.fn(), reviewScope: jest.fn() }));
import { getToken } from "next-auth/jwt";
import { materialReviewModel } from "@/lib/materialApprovalStore";
import { GET, POST } from "@/app/api/material-review/route";
import { materialHash } from "@/lib/materialApproval";
import { getActiveWords } from "@/lib/wordBank";
beforeEach(() => { jest.clearAllMocks(); process.env.DART_RESEARCH_ENABLED = "true"; process.env.NEXTAUTH_SECRET = "synthetic-only"; });
afterAll(() => { delete process.env.DART_RESEARCH_ENABLED; delete process.env.NEXTAUTH_SECRET; });
test.each([null, { sub: "synthetic-student", role: "user" }])("guest/student cannot review or touch storage", async token => {
  (getToken as jest.Mock).mockResolvedValue(token);
  expect((await GET(new NextRequest("https://test/api/material-review?ageGroup=g15_16"))).status).toBe(403);
  expect((await POST(new NextRequest("https://test/api/material-review", { method: "POST" }))).status).toBe(403);
  expect(materialReviewModel).not.toHaveBeenCalled();
});
test("teacher cannot bypass origin guard; default-off blocks admin", async () => {
  (getToken as jest.Mock).mockResolvedValue({ sub: "synthetic-teacher", role: "teacher" });
  expect((await POST(new NextRequest("https://test/api/material-review", { method: "POST", headers: { origin: "https://other" } }))).status).toBe(403);
  delete process.env.DART_RESEARCH_ENABLED;
  (getToken as jest.Mock).mockResolvedValue({ sub: "admin", role: "admin" });
  expect((await GET(new NextRequest("https://test/api/material-review"))).status).toBe(403);
  expect(materialReviewModel).not.toHaveBeenCalled();
});
test("teacher approval records server identity and rejects a stale revision", async () => {
  (getToken as jest.Mock).mockResolvedValue({ sub: "synthetic-teacher", role: "teacher" });
  const create = jest.fn().mockResolvedValue({});
  const updateOne = jest.fn().mockResolvedValue({ modifiedCount: 0 });
  (materialReviewModel as jest.Mock).mockResolvedValue({ create, updateOne });
  const word = getActiveWords()[0];
  const body = { itemId: word.id, ageGroup: "g15_16", status: "approved", revision: 0,
    contentHash: materialHash(word), reviewedBy: "forged-client-id", tasks: [{ type: 1, prompt: "Synthetic reviewed prompt", expectedAnswer: "synthetic" }], allowedTypes: [1] };
  const request = (revision: number) => new NextRequest("https://test/api/material-review", { method: "POST", headers: { origin: "https://test", "Content-Type": "application/json" }, body: JSON.stringify({ ...body, revision }) });
  expect((await POST(request(0))).status).toBe(200);
  expect(create.mock.calls[0][0].reviewedBy).toBe("synthetic-teacher");
  expect(create.mock.calls[0][0].revision).toBe(1);
  expect((await POST(request(1))).status).toBe(409);
});
