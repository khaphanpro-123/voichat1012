// No Atlas connection or real credentials: all provisioning dependencies mocked.
const { parseOptions, makeCredentials, provision, HOST, DATABASE } = require("@/scripts/provision-classroom.cjs");

describe("one-time classroom provisioning", () => {
  it("accepts only grades 1–4 or 6–9, under 40 students and non-secret CLI arguments", () => {
    expect(parseOptions(["--grade", "7", "--students", "39", "--user", "TEST_USER"])).toMatchObject({ grade: 7, students: 39 });
    expect(() => parseOptions(["--grade", "10", "--students", "3", "--user", "TEST_USER"])).toThrow();
    expect(() => parseOptions(["--grade", "7", "--students", "40", "--user", "TEST_USER"])).toThrow();
    expect(() => parseOptions(["--grade", "7", "--students", "3", "--user", "name:password"])).toThrow();
  });

  it.each([1, 2, 3, 4])("permits grade %i provisioning without relaxing student limits", grade => {
    expect(parseOptions(["--grade", String(grade), "--students", "2", "--user", "TEST_USER"]).grade).toBe(grade);
    expect(() => parseOptions(["--grade", String(grade), "--students", "40", "--user", "TEST_USER"])).toThrow();
  });

  it.each(["0", "5", "10", "1.5"])("refuses unsupported grade %s", grade => {
    expect(() => parseOptions(["--grade", grade, "--students", "2", "--user", "TEST_USER"])).toThrow();
  });

  it("generates unique account codes and individual high-entropy secrets", () => {
    let n = 0;
    const bytes = (length: number) => Buffer.alloc(length, ++n);
    const generated = makeCredentials(3, bytes);
    expect(generated.classCode).toMatch(/^CL-[A-F0-9]{16}$/);
    expect(generated.accounts.map((row: any) => row.accountCode)).toEqual(["T01", "S01", "S02", "S03"]);
    expect(new Set(generated.accounts.map((row: any) => row.secret)).size).toBe(4);
    expect(generated.accounts.every((row: any) => row.secret.length >= 32)).toBe(true);
  });

  it("creates one inactive then active class and hashed accounts in the pinned Free test DB", async () => {
    const classes = { createIndex: jest.fn(async () => undefined), insertOne: jest.fn(async () => undefined),
      updateOne: jest.fn(async () => ({ matchedCount: 1 })) };
    const accounts = { createIndex: jest.fn(async () => undefined), insertMany: jest.fn(async () => undefined) };
    const attempts = { createIndex: jest.fn(async () => "classId_1_accountId_1_lessonId_1"),
      listIndexes: jest.fn(() => ({ toArray: async () => [{ name: "classId_1_accountId_1_lessonId_1",
        unique: true, key: { classId: 1, accountId: 1, lessonId: 1 } }] })) };
    const session = { withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()), endSession: jest.fn(async () => undefined) };
    const db = { databaseName: DATABASE, collection: jest.fn((name: string) =>
      name === "teachingclasses" ? classes : name === "teachingaccounts" ? accounts : attempts) };
    const client = { connect: jest.fn(async () => undefined), db: jest.fn(() => db),
      startSession: jest.fn(() => session), close: jest.fn(async () => undefined) };
    const MongoClient = jest.fn(() => client);
    const ObjectId = jest.fn(() => ({ toString: () => "synthetic-class-id" }));
    const hashSecret = jest.fn(async (_secret: string, rounds: number) => `synthetic-hash-${rounds}`);
    let counter = 0;
    const bytes = (length: number) => Buffer.alloc(length, ++counter);
    const result = await provision({ grade: 7, students: 2, username: "TEST_USER", password: "synthetic-db-password" },
      { MongoClient, ObjectId, hashSecret, bytes });
    expect(MongoClient).toHaveBeenCalledWith(`mongodb+srv://${HOST}/${DATABASE}`,
      expect.objectContaining({ auth: { username: "TEST_USER", password: "synthetic-db-password" }, authSource: "admin", tls: true }));
    expect(db.collection.mock.calls.map(([name]: [string]) => name)).toEqual(["teachingclasses", "teachingaccounts", "teachingattempts"]);
    expect(attempts.createIndex).toHaveBeenCalledWith({ classId: 1, accountId: 1, lessonId: 1 }, { unique: true });
    expect(attempts.listIndexes).toHaveBeenCalledTimes(1);
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(classes.insertOne.mock.calls[0][0]).toMatchObject({ grade: 7, maxStudents: 2, active: false });
    expect(classes.updateOne).toHaveBeenCalledWith(expect.objectContaining({ active: false }),
      expect.objectContaining({ $set: expect.objectContaining({ active: true }) }), expect.objectContaining({ session }));
    const rows = accounts.insertMany.mock.calls[0][0];
    expect(rows).toHaveLength(3);
    expect(rows.every((row: any) => row.secretHash === "synthetic-hash-12" && !Object.hasOwn(row, "secret"))).toBe(true);
    expect(result.classId).toBe("synthetic-class-id");
    expect(client.close).toHaveBeenCalledTimes(1);
  });

  it("refuses provisioning when the attempt index is not confirmed unique", async () => {
    const attempts = { createIndex: jest.fn(async () => "attempt_index"),
      listIndexes: jest.fn(() => ({ toArray: async () => [{ name: "attempt_index", unique: false,
        key: { classId: 1, accountId: 1, lessonId: 1 } }] })) };
    const classes = { createIndex: jest.fn(async () => undefined), insertOne: jest.fn() };
    const accounts = { createIndex: jest.fn(async () => undefined), insertMany: jest.fn() };
    const db = { databaseName: DATABASE, collection: jest.fn((name: string) =>
      name === "teachingclasses" ? classes : name === "teachingaccounts" ? accounts : attempts) };
    const client = { connect: jest.fn(async () => undefined), db: jest.fn(() => db),
      startSession: jest.fn(), close: jest.fn(async () => undefined) };
    await expect(provision({ grade: 7, students: 1, username: "TEST_USER", password: "synthetic" },
      { MongoClient: jest.fn(() => client), ObjectId: jest.fn() })).rejects.toThrow("Unique attempt index not verified");
    expect(classes.insertOne).not.toHaveBeenCalled();
    expect(accounts.insertMany).not.toHaveBeenCalled();
    expect(client.close).toHaveBeenCalledTimes(1);
  });
});
