jest.mock("@/lib/teachingAccess", () => ({ getTeachingAccess: jest.fn() }));
jest.mock("@/lib/teachingDb", () => ({ getTeachingModels: jest.fn() }));

import { NextRequest } from "next/server";
import { getTeachingAccess } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";
import { GET as getLessons, POST as createLesson } from "@/app/api/classroom/lessons/route";
import { GET as getAttempts, POST as submitAttempt } from "@/app/api/classroom/attempts/route";

const id = "0123456789abcdef01234567";
const other = "abcdef0123456789abcdef01";
const access = getTeachingAccess as jest.Mock;
const lessonModel = { find: jest.fn(), findOne: jest.fn(), create: jest.fn() };
const classModel = { updateOne: jest.fn() };
const transaction = { withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()), endSession: jest.fn(async () => undefined) };
const attemptModel = { find: jest.fn(), create: jest.fn(), db: { startSession: jest.fn(async () => transaction) } };
const accountModel = { find: jest.fn() };
const req = (path: string, body: unknown) => new NextRequest(`https://example.test${path}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const lesson = { _id: id, classId: id, title: "Vocabulary", questions: [{ prompt: "Word?", options: ["A", "B", "C", "D"], correctIndex: 2 }] };

describe("teaching-only classroom route isolation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    access.mockResolvedValue({ classId: id, accountId: other, role: "student" });
    (getTeachingModels as jest.Mock).mockResolvedValue({ TeachingClass: classModel, TeachingLesson: lessonModel, TeachingAttempt: attemptModel, TeachingAccount: accountModel });
    classModel.updateOne.mockReturnValue({ session: jest.fn(async () => ({ matchedCount: 1 })) });
    lessonModel.find.mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => [lesson] }) }), lean: async () => [lesson] });
    lessonModel.findOne.mockReturnValue({ lean: async () => lesson });
    attemptModel.find.mockReturnValue({ lean: async () => [] });
    accountModel.find.mockReturnValue({ lean: async () => [] });
    attemptModel.create.mockImplementation(async ([data]: any[]) => [{ ...data }]);
  });

  it("rejects guests before any lesson query", async () => {
    access.mockResolvedValue(null);
    expect((await getLessons()).status).toBe(401);
    expect(lessonModel.find).not.toHaveBeenCalled();
    expect((await submitAttempt(req("/api/classroom/attempts", { lessonId: id, answers: [2] }))).status).toBe(401);
  });

  it("never exposes answer keys to students", async () => {
    const response = await getLessons();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.lessons[0].questions[0].correctIndex).toBeUndefined();
    expect(lessonModel.find).toHaveBeenCalledWith({ classId: id, active: true });
  });

  it("forbids students from authoring lessons", async () => {
    const response = await createLesson(req("/api/classroom/lessons", { title: "Bad", questions: [] }));
    expect(response.status).toBe(403);
    expect(lessonModel.create).not.toHaveBeenCalled();
  });

  it("server grades one classroom lesson and ignores forged score and account", async () => {
    const response = await submitAttempt(req("/api/classroom/attempts", { lessonId: id, answers: [2], score: 999, accountId: "victim", classId: "victim" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ score: 1, total: 1 });
    expect(lessonModel.findOne).toHaveBeenCalledWith({ _id: id, classId: id, active: true });
    expect(classModel.updateOne).toHaveBeenCalledWith({ _id: id, active: true }, { $inc: { writeVersion: 1 } });
    expect(attemptModel.create).toHaveBeenCalledWith([{ classId: id, accountId: other, lessonId: id, score: 1, total: 1 }], { session: transaction });
    expect(transaction.endSession).toHaveBeenCalled();
  });

  it("rejects duplicate completion without overwriting score", async () => {
    attemptModel.create.mockRejectedValue({ code: 11000 });
    expect((await submitAttempt(req("/api/classroom/attempts", { lessonId: id, answers: [2] }))).status).toBe(409);
  });

  it("rejects an in-flight attempt when the class was closed before its transactional write", async () => {
    classModel.updateOne.mockReturnValue({ session: jest.fn(async () => ({ matchedCount: 0 })) });
    expect((await submitAttempt(req("/api/classroom/attempts", { lessonId: id, answers: [2] }))).status).toBe(409);
    expect(attemptModel.create).not.toHaveBeenCalled();
    expect(transaction.endSession).toHaveBeenCalled();
  });

  it("shows only own attempts to a student", async () => {
    const response = await getAttempts();
    expect(response.status).toBe(200);
    expect(attemptModel.find).toHaveBeenCalledWith({ classId: id, accountId: other });
    expect(accountModel.find).not.toHaveBeenCalled();
  });

  it("teacher can see only pinned class roster and attempts", async () => {
    access.mockResolvedValue({ classId: id, accountId: other, role: "teacher" });
    const response = await getAttempts();
    expect(response.status).toBe(200);
    expect(accountModel.find).toHaveBeenCalledWith({ classId: id, role: "student", active: true }, { accountCode: 1 });
    expect(attemptModel.find).toHaveBeenCalledWith({ classId: id });
  });
});
