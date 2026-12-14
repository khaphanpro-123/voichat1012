import { NextRequest } from "next/server";

const getSession = jest.fn();
const connect = jest.fn();
const mockUpdateUser = jest.fn();
jest.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => getSession(...args) }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/db", () => ({ connectDB: (...args: unknown[]) => connect(...args) }));
jest.mock("@/app/models/GrammarError", () => ({ __esModule: true, default: {} }));
jest.mock("@/app/models/User", () => ({ __esModule: true, default: { findByIdAndUpdate: (...args: unknown[]) => mockUpdateUser(...args) } }));

const ownId = "507f1f77bcf86cd799439011";
const otherId = "507f1f77bcf86cd799439012";

beforeEach(() => {
  getSession.mockReset();
  connect.mockReset();
  mockUpdateUser.mockReset();
});

test("grammar write and delete reject foreign owner before DB", async () => {
  const { POST, DELETE } = await import("@/app/api/grammar-errors/route");
  getSession.mockResolvedValue({ user: { id: ownId } });
  const body = JSON.stringify({ userId: otherId, sentence: "A dog runs.", correctedSentence: "A dog runs.", errorType: "grammar", clearAll: true });
  const post = await POST(new NextRequest("https://example.test/api/grammar-errors", { method: "POST", body }));
  const remove = await DELETE(new NextRequest("https://example.test/api/grammar-errors", { method: "DELETE", body }));
  expect(post.status).toBe(403);
  expect(remove.status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});

test("grammar history denies anonymous and foreign owner before DB", async () => {
  const { GET } = await import("@/app/api/grammar-errors/route");
  getSession.mockResolvedValueOnce(null);
  const anonymous = await GET(new NextRequest(`https://example.test/api/grammar-errors?userId=${otherId}`));
  expect(anonymous.status).toBe(401);
  getSession.mockResolvedValueOnce({ user: { id: ownId } });
  const foreign = await GET(new NextRequest(`https://example.test/api/grammar-errors?userId=${otherId}`));
  expect(foreign.status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});

test("profile read and write deny foreign path before DB", async () => {
  const { GET, PUT } = await import("@/app/api/profile/[userId]/route");
  getSession.mockResolvedValue({ user: { id: ownId } });
  const context = { params: Promise.resolve({ userId: otherId }) };
  expect((await GET(new Request("https://example.test/api/profile/other"), context)).status).toBe(403);
  expect((await PUT(new Request("https://example.test/api/profile/other", { method: "PUT", body: "{}" }), context)).status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});

test("settings and user lookup deny foreign owner before DB", async () => {
  const { PUT } = await import("@/app/api/settings/route");
  const { GET } = await import("@/app/api/users/[id]/route");
  getSession.mockResolvedValue({ user: { id: ownId } });
  const settings = await PUT(new Request("https://example.test/api/settings", { method: "PUT", body: JSON.stringify({ userId: otherId, name: "Other" }) }));
  expect(settings.status).toBe(403);
  const lookup = await GET(new NextRequest("https://example.test/api/users/other"), { params: Promise.resolve({ id: otherId }) });
  expect(lookup.status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});

test("settings owner response excludes password hash", async () => {
  const { PUT } = await import("@/app/api/settings/route");
  getSession.mockResolvedValue({ user: { id: ownId } });
  mockUpdateUser.mockResolvedValue({ _id: ownId, fullName: "Test", email: "test@example.test", password: "hashed-secret", role: "admin" });
  const response = await PUT(new Request("https://example.test/api/settings", { method: "PUT", body: JSON.stringify({ userId: ownId, name: "Test" }) }));
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data.data).toEqual({ id: ownId, fullName: "Test", email: "test@example.test" });
  expect(JSON.stringify(data)).not.toContain("hashed-secret");
});
