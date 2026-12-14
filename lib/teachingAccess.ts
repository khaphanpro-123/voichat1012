import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { getActiveTeachingIdentity } from "@/lib/teachingAuth";
import { configuredTeachingClass } from "@/lib/teachingAuth";
import { getTeachingModels } from "@/lib/teachingDb";

export async function getTeachingAccess() {
  const session = await getServerSession(authOptions);
  return getActiveTeachingIdentity(session?.user);
}

// Deletion/status remain available to the original teacher after closing a
// class. All other classroom routes still require active membership.
export async function getTeachingDataTeacher() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  const classId = configuredTeachingClass();
  if (!classId || user?.classId !== classId ||
      typeof user?.teachingAccountId !== "string" || !/^[a-fA-F0-9]{24}$/.test(user.teachingAccountId)) return null;
  const { TeachingClass, TeachingAccount } = await getTeachingModels();
  const classroom = await TeachingClass.findOne({ _id: classId },
    { classCode: 1, grade: 1, active: 1, deletionAudit: 1 }).lean() as any;
  if (!classroom) return null;
  const teacher = await TeachingAccount.findOne({ _id: user.teachingAccountId,
    classId, role: "teacher", active: true }, { role: 1 }).lean() as any;
  if (!teacher) return null;
  return { classId, accountId: String(teacher._id), classroom };
}
