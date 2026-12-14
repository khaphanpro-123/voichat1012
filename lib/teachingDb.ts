import mongoose, { type Connection } from "mongoose";
import { TeachingClassSchema } from "@/app/models/TeachingClass";
import { TeachingAccountSchema } from "@/app/models/TeachingAccount";
import { TeachingLessonSchema } from "@/app/models/TeachingLesson";
import { TeachingAttemptSchema } from "@/app/models/TeachingAttempt";

// Classroom preview must never inherit the main site's MONGO_URI/MONGO_DB.
// This host and database are the separate Free Atlas test environment.
const CLASSROOM_HOST = "classroomtest.3otlrtx.mongodb.net";
export const CLASSROOM_DB = "classroom_preview";

type TeachingModels = {
  TeachingClass: ReturnType<Connection["model"]>;
  TeachingAccount: ReturnType<Connection["model"]>;
  TeachingLesson: ReturnType<Connection["model"]>;
  TeachingAttempt: ReturnType<Connection["model"]>;
};

let cached: Promise<TeachingModels> | null = null;

function classroomUri(): string {
  const uri = process.env.CLASSROOM_MONGO_URI;
  if (!uri) throw new Error("Missing CLASSROOM_MONGO_URI");
  if (uri === process.env.MONGO_URI) throw new Error("Classroom database must be separate");
  let parsed: URL;
  try { parsed = new URL(uri); } catch { throw new Error("Invalid CLASSROOM_MONGO_URI"); }
  if (parsed.protocol !== "mongodb+srv:" || parsed.hostname.toLowerCase() !== CLASSROOM_HOST ||
      !["", "/", `/${CLASSROOM_DB}`].includes(parsed.pathname)) {
    throw new Error("CLASSROOM_MONGO_URI must target the ClassroomTest cluster and classroom_preview database");
  }
  return uri;
}

export async function getTeachingModels(): Promise<TeachingModels> {
  if (process.env.CLASSROOM_PILOT_ENABLED !== "true") {
    throw new Error("Classroom pilot is disabled");
  }
  if (!cached) {
    // Resolve and validate configuration before opening any connection.
    const uri = classroomUri();
    const connection = mongoose.createConnection(uri, {
      dbName: CLASSROOM_DB,
      maxPoolSize: 3,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: 5000,
      bufferCommands: false,
    });
    cached = connection.asPromise().then((ready) => ({
      TeachingClass: ready.model("TeachingClass", TeachingClassSchema),
      TeachingAccount: ready.model("TeachingAccount", TeachingAccountSchema),
      TeachingLesson: ready.model("TeachingLesson", TeachingLessonSchema),
      TeachingAttempt: ready.model("TeachingAttempt", TeachingAttemptSchema),
    })).catch(async () => {
      cached = null;
      await connection.close().catch(() => undefined);
      throw new Error("Classroom database unavailable");
    });
  }
  return cached;
}
