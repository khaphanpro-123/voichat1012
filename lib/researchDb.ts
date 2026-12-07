// lib/researchDb.ts
//
// Separate Mongoose connection for the research database, isolated from the
// production `viettalk` DB used by lib/db.ts. Reads config from RESEARCH_MONGO_URI
// and RESEARCH_MONGO_DB only. Generic MONGO_* variables are never fallbacks.
//
// Usage:
//   import { connectResearchDB } from "@/lib/researchDb";
//   await connectResearchDB();
//   // Then use models registered on the research connection, e.g.
//   //   ResearchReviewLog.find(...)
//
// Model registration: research collections should be registered on this
// connection explicitly to avoid accidental cross-DB writes. See
// research/db/models.ts (created by Ngày 6 migration).

import mongoose, { type Connection } from "mongoose";

interface CachedResearchConnection {
  conn: Connection | null;
  promise: Promise<Connection> | null;
  target?: string;
}

let cached: CachedResearchConnection = (global as any)._researchMongoose;
if (!cached) {
  cached = (global as any)._researchMongoose = { conn: null, promise: null };
}

// Small pool: research writes are burst-y (batch enrol, batch review submissions)
// but M0-friendly. Keep separate from production pool.
//
// This helper is intentionally pure so missing/isolation cases can be tested
// without opening a socket or inspecting a secret value in a log.
export function resolveResearchDbConfig(env: Record<string, string | undefined> = process.env) {
  const uri = env.RESEARCH_MONGO_URI;
  const dbName = env.RESEARCH_MONGO_DB;
  if (!uri || !dbName || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,63}$/.test(dbName) ||
      ["viettalk", "classroom_preview"].includes(dbName.toLowerCase()) ||
      (env.MONGO_DB && dbName === env.MONGO_DB) || (env.MONGO_URI && uri === env.MONGO_URI)) {
    throw new Error("Explicit isolated research MongoDB configuration required");
  }
  let parsed: URL;
  try { parsed = new URL(uri); }
  catch { throw new Error("Invalid research MongoDB URI"); }
  if (parsed.protocol !== "mongodb+srv:" || !parsed.hostname.endsWith(".mongodb.net") || parsed.port ||
      !["", "/", `/${dbName}`].includes(parsed.pathname)) {
    throw new Error("Dedicated Atlas research URI required");
  }
  return { uri, dbName };
}

const buildOptions = (dbName: string) => ({
  dbName,
  maxPoolSize: 3,
  minPoolSize: 1,
  maxIdleTimeMS: 30000,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  bufferCommands: true,
});

export async function connectResearchDB(): Promise<Connection> {
  const { uri, dbName } = resolveResearchDbConfig();
  const target = `${uri}|${dbName}`;
  if ((cached.conn || cached.promise) && cached.target !== target) {
    throw new Error("Research connection target changed; refusing cached connection reuse");
  }

  if (cached.conn && cached.conn.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.target = target;
    const opts = buildOptions(dbName);
    cached.promise = mongoose
      .createConnection(uri, opts)
      .asPromise()
      .then((c) => {
        console.log(
          `[ResearchDB] Connected to ${opts.dbName} ` +
          `(readyState=${c.readyState})`
        );
        return c;
      })
      .catch((err) => {
        cached.promise = null;
        cached.target = undefined;
        throw err;
      });
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    cached.target = undefined;
    throw err;
  }

  return cached.conn;
}

export function isResearchConnected(): boolean {
  return cached.conn?.readyState === 1;
}

// For scripts that want a one-shot connect + disconnect (e.g. migrations,
// backups). Do NOT call this from route handlers — they should reuse the
// cached connection.
export async function withResearchDB<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
  const c = await connectResearchDB();
  return fn(c);
}
