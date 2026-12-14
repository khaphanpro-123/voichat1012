import { NextRequest, NextResponse } from "next/server";
import { getTeachingAccess } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";

function publicLesson(lesson: any, teacher: boolean) {
  return {
    id: String(lesson._id),
    title: lesson.title,
    questions: lesson.questions.map((q: any) => ({
      prompt: q.prompt,
      options: q.options,
      ...(teacher ? { correctIndex: q.correctIndex } : {}),
    })),
  };
}

export async function GET() {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { TeachingLesson } = await getTeachingModels();
  const lessons = await TeachingLesson.find({ classId: access.classId, active: true }).sort({ createdAt: -1 }).limit(30).lean();
  return NextResponse.json({ lessons: lessons.map((lesson: any) => publicLesson(lesson, access.role === "teacher")) });
}

export async function POST(request: NextRequest) {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (access.role !== "teacher") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const title = body?.title;
  const questions = body?.questions;
  if (typeof title !== "string" || title.trim().length < 1 || title.trim().length > 120 ||
      !Array.isArray(questions) || questions.length < 1 || questions.length > 20 ||
      !questions.every((q: any) => typeof q?.prompt === "string" && q.prompt.trim().length > 0 && q.prompt.length <= 300 &&
        Array.isArray(q.options) && q.options.length === 4 && q.options.every((x: any) => typeof x === "string" && x.trim().length > 0 && x.length <= 160) &&
        Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4)) {
    return NextResponse.json({ error: "Invalid lesson" }, { status: 400 });
  }
  const { TeachingLesson } = await getTeachingModels();
  const lesson = await TeachingLesson.create({
    classId: access.classId,
    createdBy: access.accountId,
    title: title.trim(),
    questions: questions.map((q: any) => ({ prompt: q.prompt.trim(), options: q.options.map((x: string) => x.trim()), correctIndex: q.correctIndex })),
  });
  return NextResponse.json({ lesson: publicLesson(lesson, true) }, { status: 201 });
}
