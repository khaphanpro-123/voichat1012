import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getTeachingAccess } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";

export async function GET() {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { TeachingLesson, TeachingAttempt, TeachingAccount } = await getTeachingModels();
  const lessons = await TeachingLesson.find({ classId: access.classId, active: true }, { title: 1 }).lean();
  if (access.role === "student") {
    const attempts = await TeachingAttempt.find({ classId: access.classId, accountId: access.accountId }).lean();
    return NextResponse.json({ lessons: lessons.map((x: any) => ({ id: String(x._id), title: x.title })),
      attempts: attempts.map((x: any) => ({ lessonId: String(x.lessonId), score: x.score, total: x.total, completedAt: x.createdAt })) });
  }
  const [accounts, attempts] = await Promise.all([
    TeachingAccount.find({ classId: access.classId, role: "student", active: true }, { accountCode: 1 }).lean(),
    TeachingAttempt.find({ classId: access.classId }).lean(),
  ]);
  return NextResponse.json({
    lessons: lessons.map((x: any) => ({ id: String(x._id), title: x.title })),
    students: accounts.map((x: any) => ({ id: String(x._id), code: x.accountCode })),
    attempts: attempts.map((x: any) => ({ studentId: String(x.accountId), lessonId: String(x.lessonId), score: x.score, total: x.total, completedAt: x.createdAt })),
  });
}

export async function POST(request: NextRequest) {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (access.role !== "student") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!mongoose.isValidObjectId(body?.lessonId) || !Array.isArray(body?.answers) || body.answers.length > 20 ||
      !body.answers.every((answer: any) => Number.isInteger(answer) && answer >= 0 && answer < 4)) {
    return NextResponse.json({ error: "Invalid answers" }, { status: 400 });
  }
  const { TeachingClass, TeachingLesson, TeachingAttempt } = await getTeachingModels();
  const lesson = await TeachingLesson.findOne({ _id: body.lessonId, classId: access.classId, active: true }).lean() as any;
  if (!lesson || body.answers.length !== lesson.questions.length) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
  const score = lesson.questions.reduce((n: number, q: any, i: number) => n + Number(q.correctIndex === body.answers[i]), 0);
  const session = await TeachingAttempt.db.startSession();
  try {
    let saved: any;
    await session.withTransaction(async () => {
      // Every attempt writes the class document. Closing the class in the
      // deletion transaction then conflicts with any in-flight attempt.
      const classWrite = await TeachingClass.updateOne(
        { _id: access.classId, active: true }, { $inc: { writeVersion: 1 } },
      ).session(session);
      if (classWrite.matchedCount !== 1) throw new Error("CLASS_CLOSED");
      const [attempt] = await TeachingAttempt.create([{
        classId: access.classId, accountId: access.accountId,
        lessonId: lesson._id, score, total: lesson.questions.length,
      }], { session });
      saved = attempt;
    });
    return NextResponse.json({ score: saved.score, total: saved.total }, { status: 201 });
  } catch (error: any) {
    if (error?.code === 11000) return NextResponse.json({ error: "Already completed" }, { status: 409 });
    if (error?.message === "CLASS_CLOSED") return NextResponse.json({ error: "Class closed" }, { status: 409 });
    throw error;
  } finally {
    await session.endSession();
  }
}
