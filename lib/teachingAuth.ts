import { compare } from "bcryptjs";
import { getTeachingModels } from "@/lib/teachingDb";

const objectId = /^[a-fA-F0-9]{24}$/;
const attempts = new Map<string, { count: number; reset: number }>();

export function configuredTeachingClass(): string | null {
  const id = process.env.CLASSROOM_PILOT_CLASS_ID;
  return process.env.CLASSROOM_PILOT_ENABLED === "true" && id && objectId.test(id) ? id : null;
}

function allowAttempt(key: string): boolean {
  const now = Date.now();
  if (attempts.size > 1000) {
    for (const [k, row] of attempts) if (row.reset <= now) attempts.delete(k);
    if (attempts.size > 1000) return false;
  }
  const row = attempts.get(key);
  if (!row || row.reset <= now) {
    attempts.set(key, { count: 1, reset: now + 15 * 60_000 });
    return true;
  }
  if (row.count >= 10) return false;
  row.count++;
  return true;
}

export async function authorizeTeachingAccount(credentials: Record<string, unknown> | undefined) {
  const classId = configuredTeachingClass();
  if (!classId || !credentials) return null;
  const { classCode, accountCode, secret } = credentials;
  if (typeof classCode !== "string" || typeof accountCode !== "string" || typeof secret !== "string" ||
      secret.length < 16 || secret.length > 128) return null;
  const code = classCode.trim().toUpperCase();
  const alias = accountCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{8,24}$/.test(code) || !/^[A-Z0-9-]{2,16}$/.test(alias)) return null;
  // This process-local limiter is a backstop, not a distributed deployment limit.
  if (!allowAttempt(`${code}:${alias}`)) return null;
  try {
    const { TeachingClass, TeachingAccount } = await getTeachingModels();
    const classroom = await TeachingClass.findOne({ _id: classId, classCode: code }).lean();
    if (!classroom || ![1, 2, 3, 4, 6, 7, 8, 9].includes((classroom as any).grade) ||
        (classroom as any).maxStudents < 1 || (classroom as any).maxStudents > 39) return null;
    const account = await TeachingAccount.findOne({ classId, accountCode: alias, active: true }).select("+secretHash").lean();
    if (!account || !["student", "teacher"].includes((account as any).role) ||
        typeof (account as any).secretHash !== "string" ||
        !await compare(secret, (account as any).secretHash)) return null;
    // A closed class has no teaching access. Its original teacher may sign in
    // only to inspect deletion status and retry verification via /data.
    if (!(classroom as any).active && (account as any).role !== "teacher") return null;
    const accountId = String((account as any)._id);
    if (!objectId.test(accountId)) return null;
    return { id: `teaching:${accountId}`, name: alias, role: "user",
      teachingAccountId: accountId, classId, teachingRole: (account as any).role };
  } catch { return null; }
}

// Revalidate current membership on every classroom request; a JWT alone must
// not keep deleted/disabled pupils or teachers authorized.
export async function getActiveTeachingIdentity(user: any) {
  const classId = configuredTeachingClass();
  if (!classId || user?.classId !== classId ||
      typeof user?.teachingAccountId !== "string" || !objectId.test(user.teachingAccountId)) return null;
  const { TeachingClass, TeachingAccount } = await getTeachingModels();
  const classroom = await TeachingClass.findOne({ _id: classId, active: true }).lean();
  if (!classroom || ![1, 2, 3, 4, 6, 7, 8, 9].includes((classroom as any).grade)) return null;
  const account = await TeachingAccount.findOne({ _id: user.teachingAccountId, classId, active: true }).lean();
  if (!account || !["student", "teacher"].includes((account as any).role)) return null;
  return { accountId: String((account as any)._id), classId,
    role: (account as any).role as "student" | "teacher",
    accountCode: (account as any).accountCode as string, grade: (classroom as any).grade as number };
}
