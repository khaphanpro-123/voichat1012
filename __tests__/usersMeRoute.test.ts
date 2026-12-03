jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn() }));
jest.mock("@/app/models/User", () => ({ __esModule: true, default: { findById: jest.fn() } }));

import { getServerSession } from "next-auth";
import { connectDB } from "@/lib/db";
import User from "@/app/models/User";
import { GET } from "@/app/api/users/me/route";

const session = getServerSession as jest.Mock;
const findById = User.findById as jest.Mock;

describe("current ordinary user", () => {
  beforeEach(() => jest.clearAllMocks());

  it("rejects missing or malformed identity before DB access", async () => {
    session.mockResolvedValue({ user: { email: "victim@example.test", id: "invalid" } });
    expect((await GET()).status).toBe(401);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("looks up only the session ID and omits password", async () => {
    const id = "0123456789abcdef01234567";
    session.mockResolvedValue({ user: { id, email: "forged@example.test" } });
    const lean = jest.fn().mockResolvedValue({ email: "owner@example.test", fullName: "Owner", role: "user", password: "secret" });
    const select = jest.fn().mockReturnValue({ lean });
    findById.mockReturnValue({ select });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(findById).toHaveBeenCalledWith(id);
    expect(select).toHaveBeenCalledWith("email fullName role createdAt");
    const body = await response.json();
    expect(body.user.email).toBe("owner@example.test");
    expect(body.user).not.toHaveProperty("password");
  });
});
