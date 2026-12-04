// lib/db.ts
import mongoose from "mongoose";
import { getAppDbName } from "./mongodb";

interface CachedConnection {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

let cached: CachedConnection = (global as any)._mongoose;
if (!cached) {
  cached = (global as any)._mongoose = { conn: null, promise: null };
}

// Optimized connection options - keep small for M0 free tier (500 connection limit)
const connectionOptions = {
  maxPoolSize: 3,  // Reduced from 10 - M0 has 500 limit, many serverless instances
  minPoolSize: 1,
  maxIdleTimeMS: 30000,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  bufferCommands: true,
};

export async function connectDB(): Promise<typeof mongoose> {
  // Keep ordinary production URI behavior. Preview must never inherit its DB.
  const dbName = process.env.VERCEL_ENV === "preview" ? getAppDbName() : process.env.MONGO_DB || undefined;
  // Check MONGO_URI at runtime, not build time
  const MONGO_URI = process.env.MONGO_URI;
  if (!MONGO_URI) {
    throw new Error("Missing MONGO_URI environment variable");
  }

  // Return existing connection immediately
  if (cached.conn) {
    if (dbName && cached.conn.connection.name !== dbName) throw new Error("Mongoose database mismatch");
    return cached.conn;
  }

  // Create new connection promise if not exists
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(MONGO_URI, { ...connectionOptions, dbName })
      .then((m) => {
        console.log("[DB] Connected to MongoDB");
        return m;
      })
      .catch((err) => {
        cached.promise = null; // Reset on error
        throw err;
      });
  }

  try {
    cached.conn = await cached.promise;
    if (dbName && cached.conn.connection.name !== dbName) throw new Error("Mongoose database mismatch");
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}

// Check if connected (non-blocking)
export function isConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
