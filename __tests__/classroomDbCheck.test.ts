import { PassThrough } from "stream";
const { parseArguments, readHiddenPassword, checkConnection, main, DATABASE } = require("../scripts/check-classroom-db.cjs");

describe("local classroom DB check (fake clients only)", () => {
  it("requires an Atlas host and username, without a password or URI argument", () => {
    expect(parseArguments(["--host", "cluster.example.mongodb.net", "--user", "test-user"]))
      .toEqual({ host: "cluster.example.mongodb.net", username: "test-user" });
    for (const args of [[], ["--password", "do-not-pass-secrets"],
      ["--host", "mongodb+srv://user:secret@cluster.mongodb.net", "--user", "test-user"],
      ["--host", "cluster.mongodb.net/otherdb", "--user", "test-user"]]) {
      expect(() => parseArguments(args)).toThrow();
    }
  });

  it("refuses non-interactive input instead of reading a piped password", async () => {
    await expect(readHiddenPassword(new PassThrough(), new PassThrough())).rejects.toThrow("Interactive terminal required");
  });

  it("does not echo entered characters and restores terminal state", async () => {
    const input: any = new PassThrough();
    input.isTTY = true;
    input.isRaw = false;
    input.setRawMode = jest.fn();
    const output = new PassThrough();
    let written = "";
    output.on("data", (chunk) => { written += chunk.toString(); });
    const pending = readHiddenPassword(input, output);
    input.emit("keypress", "synthetic-secret", {});
    input.emit("keypress", "\r", { name: "return" });
    await expect(pending).resolves.toBe("synthetic-secret");
    expect(written).not.toContain("synthetic-secret");
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  });

  it("supports cancellation without exposing the password", async () => {
    const input: any = new PassThrough();
    input.isTTY = true;
    input.setRawMode = jest.fn();
    const pending = readHiddenPassword(input, new PassThrough());
    input.emit("keypress", "synthetic-secret", {});
    input.emit("keypress", "", { ctrl: true, name: "c" });
    await expect(pending).rejects.toThrow("Cancelled");
    expect(input.listenerCount("keypress")).toBe(0);
  });

  it("only pings and lists metadata in the pinned DB, then closes", async () => {
    const command = jest.fn(async () => ({ ok: 1 }));
    const listCollections = jest.fn(() => ({ toArray: async () => [{ name: "not-logged" }] }));
    const close = jest.fn();
    const db = jest.fn(() => ({ databaseName: DATABASE, command, listCollections }));
    const Client = jest.fn(() => ({ connect: async () => {}, db, close }));
    const result = await checkConnection({ host: "cluster.mongodb.net", username: "test-user", password: "synthetic-secret" }, Client);
    expect(Client.mock.calls[0][0]).toBe("mongodb+srv://cluster.mongodb.net/classroom_preview");
    expect(Client.mock.calls[0][0]).not.toContain("synthetic-secret");
    expect(db).toHaveBeenCalledWith("classroom_preview");
    expect(command).toHaveBeenCalledWith({ ping: 1 }, { maxTimeMS: 10000 });
    expect(listCollections).toHaveBeenCalledWith({}, { nameOnly: true, maxTimeMS: 10000 });
    expect(result).toEqual({ database: "classroom_preview", ping: true,
      collectionAccess: true, collectionCount: 1, diagnosticReadOnly: true });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes the connection even on a DB error", async () => {
    const close = jest.fn();
    const Client = jest.fn(() => ({ connect: async () => { throw new Error("synthetic failure"); }, close }));
    await expect(checkConnection({ host: "cluster.mongodb.net", username: "test-user", password: "synthetic-secret" }, Client))
      .rejects.toThrow("synthetic failure");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("main does not log rejected input even if it contains a secret-like URI", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await main(["--host", "mongodb+srv://test-user:synthetic-secret@cluster.mongodb.net", "--user", "test-user"])).toBe(1);
      expect(error).toHaveBeenCalledTimes(1);
      const text = error.mock.calls.flat().join(" ");
      expect(text).not.toContain("synthetic-secret");
      expect(text).not.toContain("mongodb+srv");
      expect(text).not.toContain("test-user");
    } finally { error.mockRestore(); }
  });

  it("main redacts driver failures containing connection secrets", async () => {
    const output = jest.spyOn(console, "log").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const close = jest.fn();
    const Client = jest.fn(() => ({
      connect: async () => { throw new Error("mongodb+srv://test-user:synthetic-secret@cluster.mongodb.net"); }, close,
    }));
    try {
      expect(await main(["--host", "cluster.mongodb.net", "--user", "test-user"], {
        readPassword: async () => "synthetic-secret", loadMongoClient: () => Client,
      })).toBe(1);
      expect(close).toHaveBeenCalledTimes(1);
      expect(output).not.toHaveBeenCalled();
      const text = error.mock.calls.flat().join(" ");
      for (const secret of ["synthetic-secret", "mongodb+srv", "test-user", "cluster.mongodb.net"]) {
        expect(text).not.toContain(secret);
      }
    } finally { output.mockRestore(); error.mockRestore(); }
  });
});
