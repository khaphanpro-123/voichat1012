const { validateScope, cleanup } = require("@/scripts/cleanup-preview-synthetic.cjs");
const { ObjectId } = require("mongodb");

const nonce = "a1b2c3d4";
const identities = validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, nonce);

function fakeDb() {
  const ids = [new ObjectId(), new ObjectId()];
  const users = identities.map((identity: { email: string; username: string }, i: number) => ({
    _id: ids[i], ...identity, fullName: "SYNTHETIC QA", role: "user",
  }));
  const records = new Map<string, string[]>([["vocabulary", [String(ids[0])]], ["userprogresses", [String(ids[1])]]]);
  let marker: any = null;
  const writes = jest.fn();
  const db = {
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
        deleteMany: async () => { writes(); records.set(name, []); },
      };
    },
    listCollections: () => ({ toArray: async () => [...records.keys(), "users", "synthetic_cleanup_runs"].map((name) => ({ name })) }),
  };
  return { db, writes, users, records };
}

describe("Preview synthetic cleanup scope", () => {
  it("refuses wrong environment, database, nonce, or confirmation", () => {
    expect(() => validateScope({ VERCEL_ENV: "production", MONGO_DB: "classroom_preview" }, nonce)).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "viettalk" }, nonce)).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, "bad")).toThrow();
    expect(() => validateScope({ VERCEL_ENV: "preview", MONGO_DB: "classroom_preview" }, nonce, "00000000")).toThrow();
  });

  it("dry-runs without writes, then revokes only two synthetic accounts and verifies zero; retry is idempotent", async () => {
    const { db, writes, users } = fakeDb();
    const dry = await cleanup(db, identities, false, nonce);
    expect(dry).toMatchObject({ mode: "dry-run", accountCount: 2, ownedCounts: { vocabulary: 1, userprogresses: 1 } });
    expect(writes).not.toHaveBeenCalled();
    const result = await cleanup(db, identities, true, nonce);
    expect(result).toMatchObject({ mode: "verified", accountCount: 2, remainingAccounts: 0,
      remainingCounts: { vocabulary: 0, userprogresses: 0 } });
    expect(users).toHaveLength(0);
    expect((await cleanup(db, identities, true, nonce)).remainingAccounts).toBe(0);
  });

  it("refuses a mismatched account before any write", async () => {
    const { db, writes, users } = fakeDb();
    users[0].fullName = "Real person";
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("identity mismatch");
    expect(writes).not.toHaveBeenCalled();
  });

  it("refuses owned data in an unreviewed collection before any write", async () => {
    const { db, writes, records } = fakeDb();
    records.set("unknown_app_data", [String((await db.collection("users").find().toArray())[0]._id)]);
    await expect(cleanup(db, identities, true, nonce)).rejects.toThrow("Unexpected owned records");
    expect(writes).not.toHaveBeenCalled();
  });
});
