jest.mock("@/lib/mongodb", () => ({ getAppDbName: jest.fn() }));
jest.mock("mongoose", () => {
  const instance = { connection: { name: "classroom_preview", readyState: 1 }, connect: jest.fn() };
  instance.connect.mockResolvedValue(instance);
  return { __esModule: true, default: instance };
});

import mongoose from "mongoose";
import { getAppDbName } from "@/lib/mongodb";
import { connectDB } from "@/lib/db";

describe("Mongoose Preview DB pinning", () => {
  const priorUri = process.env.MONGO_URI;
  const priorVercel = process.env.VERCEL_ENV;
  afterAll(() => {
    if (priorUri === undefined) delete process.env.MONGO_URI; else process.env.MONGO_URI = priorUri;
    if (priorVercel === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = priorVercel;
  });

  it("passes the resolved DB name to Mongoose, never a URI default", async () => {
    process.env.MONGO_URI = "mongodb://unused.invalid/test";
    process.env.VERCEL_ENV = "preview";
    (getAppDbName as jest.Mock).mockReturnValue("classroom_preview");
    await connectDB();
    expect(mongoose.connect).toHaveBeenCalledWith("mongodb://unused.invalid/test", expect.objectContaining({ dbName: "classroom_preview" }));
  });

  it("rejects a cached connection to a different DB", async () => {
    (getAppDbName as jest.Mock).mockReturnValue("viettalk");
    await expect(connectDB()).rejects.toThrow("Mongoose database mismatch");
    expect(mongoose.connect).toHaveBeenCalledTimes(1);
  });

  it("does not use MONGO_URI when Preview DB resolution fails", async () => {
    (getAppDbName as jest.Mock).mockImplementationOnce(() => { throw new Error("Preview database missing"); });
    await expect(connectDB()).rejects.toThrow("Preview database missing");
    expect(mongoose.connect).toHaveBeenCalledTimes(1);
  });
});
