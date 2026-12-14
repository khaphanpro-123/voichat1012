// Synthetic configuration checks only: no network, credentials or student data.
describe("classroom database isolation on the existing site", () => {
  const names = ["CLASSROOM_PILOT_ENABLED", "CLASSROOM_MONGO_URI", "MONGO_URI", "MONGO_DB"];
  const saved = new Map(names.map((name) => [name, process.env[name]]));
  const syntheticUri = "mongodb+srv://test:synthetic@classroomtest.3otlrtx.mongodb.net/classroom_preview";

  beforeEach(() => {
    jest.resetModules();
    names.forEach((name) => delete process.env[name]);
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => saved.forEach((value, name) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }));

  function mockConnection() {
    const mongoose = require("mongoose").default;
    const ready = { model: jest.fn((name: string) => ({ name })) };
    const connection = { asPromise: jest.fn(async () => ready), close: jest.fn(async () => undefined) };
    const create = jest.spyOn(mongoose, "createConnection").mockReturnValue(connection as any);
    return { create, ready };
  }

  it("never falls back to the main site's MongoDB settings", async () => {
    const { create } = mockConnection();
    process.env.CLASSROOM_PILOT_ENABLED = "true";
    process.env.MONGO_URI = "mongodb+srv://test:synthetic@production.invalid/viettalk";
    process.env.MONGO_DB = "viettalk";
    const { getTeachingModels } = require("@/lib/teachingDb");
    await expect(getTeachingModels()).rejects.toThrow("Missing CLASSROOM_MONGO_URI");
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a production host or a production database before connecting", async () => {
    const { create } = mockConnection();
    process.env.CLASSROOM_PILOT_ENABLED = "true";
    const { getTeachingModels } = require("@/lib/teachingDb");
    process.env.CLASSROOM_MONGO_URI = "mongodb+srv://test:synthetic@production.invalid/viettalk";
    await expect(getTeachingModels()).rejects.toThrow("ClassroomTest cluster");
    process.env.CLASSROOM_MONGO_URI = "mongodb+srv://test:synthetic@classroomtest.3otlrtx.mongodb.net/viettalk";
    await expect(getTeachingModels()).rejects.toThrow("classroom_preview database");
    expect(create).not.toHaveBeenCalled();
  });

  it("binds all teaching models to the separate preview connection", async () => {
    const { create, ready } = mockConnection();
    process.env.CLASSROOM_PILOT_ENABLED = "true";
    process.env.CLASSROOM_MONGO_URI = syntheticUri;
    process.env.MONGO_DB = "viettalk";
    const { getTeachingModels } = require("@/lib/teachingDb");
    const models = await getTeachingModels();
    expect(create).toHaveBeenCalledWith(syntheticUri, expect.objectContaining({ dbName: "classroom_preview" }));
    expect(ready.model.mock.calls.map(([name]: [string]) => name)).toEqual([
      "TeachingClass", "TeachingAccount", "TeachingLesson", "TeachingAttempt",
    ]);
    expect(models.TeachingAttempt.name).toBe("TeachingAttempt");
    await getTeachingModels();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
