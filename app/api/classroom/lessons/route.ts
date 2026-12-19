import { NextRequest, NextResponse } from "next/server";
import { getTeachingAccess } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";

function publicLesson(lesson: any, teacher: boolean, completed = false) {
  const bilingual = lesson.lessonKind === "bilingual-vocabulary";
  const english = lesson.instructionLanguage === "en";
  return {
    id: String(lesson._id),
    title: lesson.title,
    ...(bilingual ? { lessonKind: lesson.lessonKind, instructionLanguage: lesson.instructionLanguage } : {}),
    questions: lesson.questions.map((q: any) => ({
      prompt: q.prompt,
      options: q.options,
      ...(bilingual ? { targetWord: q.targetWord, instruction: english ? q.instructionEn : q.instructionVi,
        ...(teacher ? { instructionVi: q.instructionVi, instructionEn: q.instructionEn,
          feedbackVi: q.feedbackVi, feedbackEn: q.feedbackEn } :
          completed ? { feedback: english ? q.feedbackEn : q.feedbackVi } : {}) } : {}),
      ...(teacher ? { correctIndex: q.correctIndex } : {}),
    })),
  };
}

export async function GET() {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { TeachingLesson, TeachingAttempt } = await getTeachingModels();
  const lessons = await TeachingLesson.find({ classId: access.classId, active: true }).sort({ createdAt: -1 }).limit(30).lean();
  const completed = access.role === "student" && lessons.some((lesson: any) => lesson.lessonKind === "bilingual-vocabulary")
    ? await TeachingAttempt.find({ classId: access.classId, accountId: access.accountId }, { lessonId: 1 }).lean() : [];
  const completedIds = new Set(completed.map((attempt: any) => String(attempt.lessonId)));
  return NextResponse.json({ lessons: lessons.map((lesson: any) => publicLesson(lesson, access.role === "teacher", completedIds.has(String(lesson._id)))) },
    { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const access = await getTeachingAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (access.role !== "teacher") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const title = body?.title;
  const questions = body?.questions;
  const bilingual = body?.lessonKind === "bilingual-vocabulary";
  if (body?.lessonKind !== undefined && !["quiz", "bilingual-vocabulary"].includes(body.lessonKind)) {
    return NextResponse.json({ error: "Invalid lesson kind" }, { status: 400 });
  }
  if (bilingual && (!["vi", "en"].includes(body.instructionLanguage) || !Array.isArray(questions) ||
      !questions.every((q: any) => typeof q?.targetWord === "string" && /^[A-Za-z][A-Za-z '-]{0,79}$/.test(q.targetWord) &&
        ["instructionVi", "instructionEn", "feedbackVi", "feedbackEn"].every(key => typeof q[key] === "string" && q[key].trim().length > 0 && q[key].length <= 300)))) {
    return NextResponse.json({ error: "Complete both instruction and feedback languages" }, { status: 400 });
  }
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
    ...(bilingual ? { lessonKind: "bilingual-vocabulary", instructionLanguage: body.instructionLanguage } : {}),
    questions: questions.map((q: any) => ({ prompt: q.prompt.trim(), options: q.options.map((x: string) => x.trim()), correctIndex: q.correctIndex,
      ...(bilingual ? { targetWord: q.targetWord.trim(), instructionVi: q.instructionVi.trim(), instructionEn: q.instructionEn.trim(),
        feedbackVi: q.feedbackVi.trim(), feedbackEn: q.feedbackEn.trim() } : {}) })),
  });
  return NextResponse.json({ lesson: publicLesson(lesson, true) }, { status: 201 });
}
