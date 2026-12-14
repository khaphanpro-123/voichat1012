import { NextRequest, NextResponse } from "next/server";
import { getTeachingDataTeacher } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";

const denied = (status: number) => NextResponse.json({ error: status === 401 ? "Unauthorized" : "Forbidden" }, { status });

// Optional teacher download. The app never uploads student records to Drive.
export async function GET(request?: NextRequest) {
  const access = await getTeachingDataTeacher();
  if (!access) return denied(401);
  const { TeachingAccount, TeachingLesson, TeachingAttempt } = await getTeachingModels();
  const classroom = access.classroom;
  if (request?.nextUrl.searchParams.get("status") === "1") {
    return NextResponse.json({ classClosed: !classroom.active, deletionAudit: classroom.deletionAudit ?? null },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  }
  if (!classroom.active) return NextResponse.json({ classClosed: true, deletionAudit: classroom.deletionAudit ?? null },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  const [accounts, lessons, attempts] = await Promise.all([
    TeachingAccount.find({ classId: access.classId, role: "student" }, { accountCode: 1 }).lean(),
    TeachingLesson.find({ classId: access.classId }, { title: 1, questions: 1, createdAt: 1 }).lean(),
    TeachingAttempt.find({ classId: access.classId }, { accountId: 1, lessonId: 1, score: 1, total: 1, createdAt: 1 }).lean(),
  ]) as [any[], any[], any[]];
  const codeById = new Map(accounts.map((account) => [String(account._id), account.accountCode]));
  const lessonById = new Map(lessons.map((lesson) => [String(lesson._id), lesson.title]));
  const backup = {
    format: "viettalk-classroom-teaching-backup-v1",
    generatedAt: new Date().toISOString(),
    notice: "Teaching records only. This is not DART research data. Keep this file in restricted teacher storage.",
    classCode: classroom.classCode,
    grade: classroom.grade,
    students: accounts.map((account) => ({ code: account.accountCode })),
    lessons: lessons.map((lesson) => ({ title: lesson.title, questions: lesson.questions, createdAt: lesson.createdAt })),
    attempts: attempts.map((attempt) => ({
      studentCode: codeById.get(String(attempt.accountId)) ?? null,
      lessonTitle: lessonById.get(String(attempt.lessonId)) ?? null,
      score: attempt.score, total: attempt.total, completedAt: attempt.createdAt,
    })),
  };
  return new NextResponse(JSON.stringify(backup), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="viettalk-classroom-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// The teacher explicitly closes this class and erases its student codes and
// attempts. Lessons and the teacher account remain archived, but cannot be
// used after the class is closed.
export async function DELETE(request: NextRequest) {
  const access = await getTeachingDataTeacher();
  if (!access) return denied(401);
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const { TeachingClass, TeachingAccount, TeachingAttempt } = await getTeachingModels();
  const classroom = access.classroom;
  if (body?.acknowledgeIrreversible !== true || body?.confirm !== `DELETE ${classroom.classCode}`) {
    return NextResponse.json({ error: "Confirmation required" }, { status: 400 });
  }
  const session = await TeachingAttempt.db.startSession();
  try {
    let attemptsDeleted = classroom.deletionAudit?.attemptsDeleted ?? 0;
    let studentAccountsDeleted = classroom.deletionAudit?.studentAccountsDeleted ?? 0;
    await session.withTransaction(async () => {
      const requestedAt = classroom.deletionAudit?.requestedAt ?? new Date();
      const closed = await TeachingClass.updateOne({ _id: access.classId, active: classroom.active },
        { $set: { active: false, "deletionAudit.requestedBy": access.accountId,
          "deletionAudit.requestedAt": requestedAt, "deletionAudit.status": "verification_pending" },
          $inc: { writeVersion: 1 } }).session(session);
      if (closed.matchedCount !== 1) throw new Error("Class state changed");
      const attempts = await TeachingAttempt.deleteMany({ classId: access.classId }).session(session);
      const students = await TeachingAccount.deleteMany({ classId: access.classId, role: "student" }).session(session);
      attemptsDeleted += attempts.deletedCount;
      studentAccountsDeleted += students.deletedCount;
      await TeachingClass.updateOne({ _id: access.classId },
        { $set: { "deletionAudit.attemptsDeleted": attemptsDeleted,
          "deletionAudit.studentAccountsDeleted": studentAccountsDeleted } }).session(session);
    });
    try {
      const [remainingAttempts, remainingStudents] = await Promise.all([
        TeachingAttempt.countDocuments({ classId: access.classId }),
        TeachingAccount.countDocuments({ classId: access.classId, role: "student" }),
      ]);
      if (remainingAttempts !== 0 || remainingStudents !== 0) throw new Error("Deletion not verified");
      await TeachingClass.updateOne({ _id: access.classId, active: false },
        { $set: { "deletionAudit.status": "verified", "deletionAudit.verifiedAt": new Date() } });
    } catch {
      await TeachingClass.updateOne({ _id: access.classId, active: false },
        { $set: { "deletionAudit.status": "verification_failed" } }).catch(() => undefined);
      return NextResponse.json({ error: "Deletion could not be verified; teacher may retry", retryable: true }, { status: 500 });
    }
    return NextResponse.json({ deleted: true, classClosed: true, attemptsDeleted, studentAccountsDeleted,
      auditStatus: "verified" }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } finally {
    await session.endSession();
  }
}
