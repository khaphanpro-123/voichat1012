jest.mock("@/lib/db", () => ({ connectDB: jest.fn(async () => {}) }));
jest.mock("@/lib/mongodb", () => ({ getAppDbName: jest.fn(() => "classroom_preview") }));
jest.mock("@/app/models/User", () => ({ __esModule: true, default: { exists: jest.fn() } }));

import { hasActivePreviewAccount } from "@/lib/previewAccountGuard";
import { connectDB } from "@/lib/db";
import { getAppDbName } from "@/lib/mongodb";
import User from "@/app/models/User";

describe("Preview account revocation guard", () => {
  const prior = process.env.VERCEL_ENV;
  afterAll(() => { if (prior === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = prior; });
  beforeEach(() => jest.clearAllMocks());

  it("does not change ordinary production flow", async () => {
    process.env.VERCEL_ENV = "production";
    expect(await hasActivePreviewAccount("0123456789abcdef01234567")).toBe(true);
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("rejects a deleted Preview account and resolves database before querying", async () => {
    process.env.VERCEL_ENV = "preview";
    (User.exists as jest.Mock).mockResolvedValue(null);
    expect(await hasActivePreviewAccount("0123456789abcdef01234567")).toBe(false);
    expect(getAppDbName).toHaveBeenCalled();
    expect(connectDB).toHaveBeenCalled();
    expect(User.exists).toHaveBeenCalledWith({ _id: "0123456789abcdef01234567" });
  });

  it("fails closed if Preview database selection is invalid", async () => {
    process.env.VERCEL_ENV = "preview";
    (getAppDbName as jest.Mock).mockImplementationOnce(() => { throw new Error("wrong DB"); });
    await expect(hasActivePreviewAccount("0123456789abcdef01234567")).rejects.toThrow("wrong DB");
    expect(connectDB).not.toHaveBeenCalled();
    expect(User.exists).not.toHaveBeenCalled();
  });
});
