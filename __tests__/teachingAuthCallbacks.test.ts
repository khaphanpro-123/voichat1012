jest.mock("next-auth/providers/credentials", () => ({
  __esModule: true, default: (options: any) => options,
}));
jest.mock("@/lib/teachingAuth", () => ({ authorizeTeachingAccount: jest.fn() }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn() }));
jest.mock("@/lib/auth", () => ({ comparePassword: jest.fn(async () => true) }));
jest.mock("@/app/models/User", () => ({ __esModule: true, default: { findOne: jest.fn() } }));

import { authOptions } from "@/lib/authOptions";
import { authorizeTeachingAccount } from "@/lib/teachingAuth";
import User from "@/app/models/User";

describe("classroom NextAuth integration", () => {
  beforeEach(() => jest.clearAllMocks());

  it("routes class credentials through separate authorization without creating a User", async () => {
    const provider: any = authOptions.providers.find((p: any) => p.id === "classroom");
    const credentials = { classCode: "CLASS-TEST", accountCode: "S01", secret: "synthetic-secret-only" };
    (authorizeTeachingAccount as jest.Mock).mockResolvedValue({ id: "teaching:test", role: "user" });
    expect(await provider.authorize(credentials)).toEqual({ id: "teaching:test", role: "user" });
    expect(authorizeTeachingAccount).toHaveBeenCalledWith(credentials);
    expect(User.findOne).not.toHaveBeenCalled();
    expect(provider.credentials).not.toHaveProperty("email");
    expect(provider.credentials).not.toHaveProperty("fullName");
  });

  it("preserves verified classroom scope across JWT and session callbacks", async () => {
    const user = { id: "teaching:abcdef0123456789abcdef01", role: "user", name: "S01",
      teachingAccountId: "abcdef0123456789abcdef01", classId: "0123456789abcdef01234567", teachingRole: "student" };
    const token = await authOptions.callbacks!.jwt!({ token: {}, user } as any);
    const session: any = await authOptions.callbacks!.session!({ session: { user: { name: "S01" } }, token } as any);
    expect(session.user).toMatchObject(user);
    expect(session.user.email).toBeUndefined();
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it("clears old classroom claims on an ordinary account sign-in", async () => {
    const token = await authOptions.callbacks!.jwt!({
      token: { classId: "old-class", teachingAccountId: "old-account", teachingRole: "teacher" },
      user: { id: "ordinary-id", role: "user" },
    } as any);
    expect(token.classId).toBeUndefined();
    expect(token.teachingAccountId).toBeUndefined();
    expect(token.teachingRole).toBeUndefined();
  });

  it("preserves the existing ordinary email/password provider", async () => {
    (User.findOne as jest.Mock).mockResolvedValue({ _id: { toString: () => "ordinary-id" },
      email: "test@example.invalid", fullName: "Synthetic User", password: "synthetic-hash", role: "user" });
    const provider: any = authOptions.providers.find((p: any) => p.id !== "classroom");
    const result = await provider.authorize({ email: "TEST@example.invalid", password: "synthetic-password" });
    expect(result.id).toBe("ordinary-id");
    expect(User.findOne).toHaveBeenCalledWith({ email: "test@example.invalid" });
  });
});
