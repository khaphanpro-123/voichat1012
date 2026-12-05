const { validateScope, verifyPreviewHost, cleanup } = require("@/scripts/cleanup-preview-synthetic.cjs");
const { ObjectId } = require("mongodb");

const nonce = "a1b2c3d4";
const identities = validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, nonce);

function fakeDb() {
  const ids = [new ObjectId(), new ObjectId()];
  const users = identities.map((identity: { email: string; username: string }, i: number) => ({
    _id: ids[i], ...identity, fullName: "SYNTHETIC QA", role: "user",
  }));
  const untouchedOwner = String(new ObjectId());
  const records = new Map<string, string[]>([
    ["vocabulary", [String(ids[0]), untouchedOwner]],
    ["vocabularies", [String(ids[1]), untouchedOwner]],
    ["teaching_exposures", [String(ids[0]), untouchedOwner]],
    ["userprogresses", [String(ids[1])]],
  ]);
  let marker: any = null;
  const writes = jest.fn();
  const db = {
    databaseName: "classroom_preview",
    collection: (name: string) => {
      if (name === "users") return {
        find: () => ({ toArray: async () => [...users] }),
        deleteMany: async () => { writes(); const count = users.length; users.splice(0); return { deletedCount: count }; },
        countDocuments: async () => users.length,
      };
      if (name === "synthetic_cleanup_runs") return {
        findOne: async () => marker,
        insertOne: async (value: any) => { writes(); marker = value; },
        updateOne: async (_: unknown, update: any) => { writes(); Object.assign(marker, update.$set); },
      };
      return {
        countDocuments: async (filter: any) => (records.get(name) || []).filter((id) => filter.userId.$in.some((value: any) => String(value) === id)).length,
        deleteMany: async (filter: any) => { writes(); records.set(name, (records.get(name) || []).filter((id) =>
          !filter.userId.$in.some((value: any) => String(value) === id))); },
      };
    },
    listCollections: () => ({ toArray: async () => [...records.keys(), "users", "synthetic_cleanup_runs"].map((name) => ({ name })) }),
  };
  return { db, writes, users, records, untouchedOwner };
}

describe("Preview synthetic cleanup scope", () => {
  it("pins the exact ClassroomTest Atlas SRV hostname before connection", () => {
    const env = { EXPECTED_MONGO_HOST: "classroomtest.abc123.mongodb.net",
      MONGO_URI: "mongodb+srv://private:masked@classroomtest.abc123.mongodb.net/classroom_preview" };
    expect(() => verifyPreviewHost(env)).not.toThrow();
    expect(() => verifyPreviewHost({ ...env, MONGO_URI: "mongodb+srv://private:masked@other.abc123.mongodb.net/classroom_preview" })).toThrow("hostname does not match");
    expect(() => verifyPreviewHost({ ...env, EXPECTED_MONGO_HOST: undefined })).toThrow("EXPECTED_MONGO_HOST");
    expect(() => verifyPreviewHost({ ...env, MONGO_URI: "mongodb://private:masked@classroomtest.abc123.mongodb.net/classroom_preview" })).toThrow("Atlas SRV URI");
  });

  it("refuses wrong environment, database, nonce, or confirmation", () => {
    expect(() => validateScope({ VERCEL_ENV: "production", MONGO_DB: "classroom_preview" }, nonce)).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "viettalk" }, nonce)).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, "bad")).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, nonce, "00000000")).toThrow();
  });

  it("dry-runs without writes, then revokes only two synthetic accounts and verifies zero; retry is idempotent", async () => {
    const { db, writes, users, records, untouchedOwner } = fakeDb();
    const dry = await cleanup(db, identities, false, nonce);
    expect(dry).toMatchObject({ mode: "dry-run", accountCount: 2,
      ownedCounts: { vocabulary: 1, vocabularies: 1, teaching_exposures: 1, userprogresses: 1 } });
    expect(writes).not.toHaveBeenCalled();
    const result = await cleanup(db, identities, true, nonce);
    expect(result).toMatchObject({ mode: "database-cleared", accountCount: 2, remainingAccounts: 0,
      remainingCounts: { vocabulary: 0, vocabularies: 0, teaching_exposures: 0, userprogresses: 0 } });
    expect(result.sessionRevocation).toBe("PENDING_PREVIEW_SECRET_ROTATION_AND_OLD_COOKIE_CHECK");
    expect(users).toHaveLength(0);
    expect(records.get("vocabulary")).toEqual([untouchedOwner]);
    expect(records.get("vocabularies")).toEqual([untouchedOwner]);
    expect(records.get("teaching_exposures")).toEqual([untouchedOwner]);
    expect((await cleanup(db, identities, true, nonce)).remainingAccounts).toBe(0);
  });

  it("refuses a mismatched account before any write", async () => {
    const { db, writes, users } = fakeDb();
    users[0].fullName = "Real person";
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("identity mismatch");
    expect(writes).not.toHaveBeenCalled();
  });

  it("refuses duplicate qa-a even when total account count is two", async () => {
    const { db, writes, users } = fakeDb();
    users[1].email = users[0].email;
    users[1].username = users[0].username;
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("identity mismatch");
    expect(writes).not.toHaveBeenCalled();
  });

  it("runner-only partial mode cleans up after the first synthetic account is provisioned", async () => {
    const { db, writes, users, records } = fakeDb();
    users.splice(1, 1);
    // Registration may stop after the first insert, before any word is seeded.
    for (const name of records.keys()) records.set(name, []);
    await expect(cleanup(db, identities, false, nonce)).rejects.toThrow("Expected one qa-a and one qa-b");
    const dry = await cleanup(db, identities, false, nonce, { allowPartial: true });
    expect(dry).toMatchObject({ mode: "dry-run", accountCount: 1 });
    expect(writes).not.toHaveBeenCalled();
    const cleared = await cleanup(db, identities, true, nonce, { allowPartial: true });
    expect(cleared).toMatchObject({ remainingAccounts: 0,
      remainingCounts: { vocabulary: 0, vocabularies: 0, userprogresses: 0 } });
    expect((await cleanup(db, identities, true, nonce, { allowPartial: true })).remainingAccounts).toBe(0);
  });

  it("refuses a different database before reading or writing", async () => {
    const { db, writes } = fakeDb();
    db.databaseName = "viettalk";
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("database mismatch");
    expect(writes).not.toHaveBeenCalled();
  });

  it("refuses owned data in an unreviewed collection before any write", async () => {
    const { db, writes, records, users } = fakeDb();
    records.set("unknown_app_data", [String(users[0]._id)]);
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("Unexpected owned records");
    expect(writes).not.toHaveBeenCalled();
  });
});
