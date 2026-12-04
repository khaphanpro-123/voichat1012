jest.mock("server-only", () => ({}), { virtual: true });

import { getAppDbName } from "@/lib/mongodb";

describe("app database name resolver", () => {
  const priorDb = process.env.MONGO_DB;
  const priorVercel = process.env.VERCEL_ENV;
  afterEach(() => {
    if (priorDb === undefined) delete process.env.MONGO_DB;
    else process.env.MONGO_DB = priorDb;
    if (priorVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = priorVercel;
  });

  it("preserves the production-compatible viettalk default", () => {
    delete process.env.MONGO_DB;
    process.env.VERCEL_ENV = "production";
    expect(getAppDbName()).toBe("viettalk");
  });

  it("selects classroom_preview when explicitly configured", () => {
    process.env.MONGO_DB = "classroom_preview";
    process.env.VERCEL_ENV = "preview";
    expect(getAppDbName()).toBe("classroom_preview");
  });

  it("fails closed for missing or invalid Preview database names", () => {
    delete process.env.MONGO_DB;
    process.env.VERCEL_ENV = "preview";
    expect(getAppDbName).toThrow("MONGO_DB is required for Preview");
    for (const invalid of ["", " viettalk", "viettalk;drop", "../viettalk", "x".repeat(64)]) {
      process.env.MONGO_DB = invalid;
      expect(getAppDbName).toThrow("Invalid MONGO_DB name");
    }
    process.env.MONGO_DB = "viettalk";
    expect(getAppDbName).toThrow("Preview requires MONGO_DB=classroom_preview");
  });
});
