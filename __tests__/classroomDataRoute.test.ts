jest.mock("@/lib/teachingAccess", () => ({ getTeachingDataTeacher: jest.fn() }));
jest.mock("@/lib/teachingDb", () => ({ getTeachingModels: jest.fn() }));

import { NextRequest } from "next/server";
import { getTeachingDataTeacher } from "@/lib/teachingAccess";
import { getTeachingModels } from "@/lib/teachingDb";
import { GET, DELETE } from "@/app/api/classroom/data/route";

const classId = "0123456789abcdef01234567";
const studentId = "abcdef0123456789abcdef01";
const lessonId = "fedcba9876543210fedcba98";
const access = getTeachingDataTeacher as jest.Mock;
const models = getTeachingModels as jest.Mock;
const session = { withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()), endSession: jest.fn(async () => undefined) };
const teachingClass = { findOne: jest.fn(), updateOne: jest.fn() };
const teachingAccount = { find: jest.fn(), deleteMany: jest.fn(), countDocuments: jest.fn() };
const teachingLesson = { find: jest.fn() };
const teachingAttempt = { find: jest.fn(), deleteMany: jest.fn(), countDocuments: jest.fn(), db: { startSession: jest.fn(async () => session) } };
const request = (body: unknown) => new NextRequest("https://example.test/api/classroom/data", {
  method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const getRequest = () => new NextRequest("https://example.test/api/classroom/data");

describe("teacher-controlled classroom backup and deletion (synthetic only)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    access.mockResolvedValue({ classId, accountId: "abcdefabcdefabcdefabcdef",
      classroom: { classCode: "CLASS-TEST", grade: 7, active: true } });
    models.mockResolvedValue({ TeachingClass: teachingClass, TeachingAccount: teachingAccount,
      TeachingLesson: teachingLesson, TeachingAttempt: teachingAttempt });
    teachingAccount.find.mockReturnValue({ lean: async () => [{ _id: studentId, accountCode: "S01", secretHash: "synthetic-secret-hash" }] });
    teachingLesson.find.mockReturnValue({ lean: async () => [{ _id: lessonId, title: "Demo", questions: [{ prompt: "Word?", options: ["A", "B", "C", "D"], correctIndex: 0 }] }] });
    teachingAttempt.find.mockReturnValue({ lean: async () => [{ accountId: studentId, lessonId, score: 1, total: 1, createdAt: new Date("2026-11-01T00:00:00Z") }] });
    teachingAttempt.deleteMany.mockReturnValue({ session: jest.fn(async () => ({ deletedCount: 1 })) });
    teachingAccount.deleteMany.mockReturnValue({ session: jest.fn(async () => ({ deletedCount: 1 })) });
    teachingClass.updateOne.mockImplementation(() => {
      const result: any = Promise.resolve({ matchedCount: 1 });
      result.session = jest.fn(async () => ({ matchedCount: 1 }));
      return result;
    });
    teachingAttempt.countDocuments.mockResolvedValue(0);
    teachingAccount.countDocuments.mockResolvedValue(0);
  });

  it("denies backup and deletion when no verified teacher identity exists", async () => {
    access.mockResolvedValue(null);
    expect((await GET(getRequest())).status).toBe(401);
    expect((await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: true }))).status).toBe(401);
    expect(models).not.toHaveBeenCalled();
  });

  it("downloads a scoped JSON backup without hashes or automatic Drive transfer", async () => {
    const response = await GET(getRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment;");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const data = await response.json();
    expect(data.format).toBe("viettalk-classroom-teaching-backup-v1");
    expect(data.students).toEqual([{ code: "S01" }]);
    expect(data.attempts[0]).toMatchObject({ studentCode: "S01", lessonTitle: "Demo", score: 1 });
    expect(JSON.stringify(data)).not.toContain("synthetic-secret-hash");
    expect(teachingAccount.find).toHaveBeenCalledWith({ classId, role: "student" }, { accountCode: 1 });
    expect(teachingAttempt.find).toHaveBeenCalledWith({ classId }, expect.anything());
    expect(teachingAttempt.deleteMany).not.toHaveBeenCalled();
  });

  it("returns teacher-only audit status without loading a pupil backup", async () => {
    const response = await GET(new NextRequest("https://example.test/api/classroom/data?status=1"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ classClosed: false, deletionAudit: null });
    expect(teachingAccount.find).not.toHaveBeenCalled();
    expect(teachingAttempt.find).not.toHaveBeenCalled();
  });

  it("requires irreversible-delete acknowledgement and exact class phrase before any deletion", async () => {
    expect((await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: false }))).status).toBe(400);
    expect((await DELETE(request({ confirm: "DELETE WRONG", acknowledgeIrreversible: true }))).status).toBe(400);
    expect(teachingAttempt.db.startSession).not.toHaveBeenCalled();
  });

  it("deletes only the chosen class's student accounts and attempts in one transaction", async () => {
    const response = await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, classClosed: true, attemptsDeleted: 1,
      studentAccountsDeleted: 1, auditStatus: "verified" });
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(teachingClass.updateOne).toHaveBeenCalledWith({ _id: classId, active: true },
      expect.objectContaining({ $set: expect.objectContaining({ active: false,
        "deletionAudit.status": "verification_pending" }), $inc: { writeVersion: 1 } }));
    expect(teachingAttempt.deleteMany).toHaveBeenCalledWith({ classId });
    expect(teachingAccount.deleteMany).toHaveBeenCalledWith({ classId, role: "student" });
    expect(session.endSession).toHaveBeenCalledTimes(1);
    expect(teachingClass.updateOne).toHaveBeenCalledWith({ _id: classId, active: false },
      expect.objectContaining({ $set: expect.objectContaining({ "deletionAudit.status": "verified" }) }));
  });

  it("never reports successful deletion while scoped records remain", async () => {
    teachingAttempt.countDocuments.mockResolvedValue(1);
    const response = await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: true }));
    expect(response.status).toBe(500);
    expect(teachingAccount.deleteMany).toHaveBeenCalledWith({ classId, role: "student" });
    expect(teachingClass.updateOne).toHaveBeenCalledWith({ _id: classId, active: false },
      { $set: { "deletionAudit.status": "verification_failed" } });
  });

  it("keeps a durable failure status and retry path when the post-commit count throws", async () => {
    teachingAttempt.countDocuments.mockRejectedValue(new Error("synthetic count unavailable"));
    const response = await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: true }));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ retryable: true });
    expect(teachingClass.updateOne).toHaveBeenCalledWith({ _id: classId, active: false },
      { $set: { "deletionAudit.status": "verification_failed" } });
  });

  it("lets the original teacher inspect and retry a closed class after post-commit verification fails", async () => {
    const audit = { requestedBy: "abcdefabcdefabcdefabcdef", requestedAt: new Date("2026-12-01"),
      status: "verification_failed", attemptsDeleted: 1, studentAccountsDeleted: 1 };
    access.mockResolvedValue({ classId, accountId: "abcdefabcdefabcdefabcdef",
      classroom: { classCode: "CLASS-TEST", grade: 7, active: false, deletionAudit: audit } });
    const status = await GET(getRequest());
    expect(status.status).toBe(200);
    expect((await status.json()).deletionAudit.status).toBe("verification_failed");
    teachingAttempt.deleteMany.mockReturnValue({ session: jest.fn(async () => ({ deletedCount: 0 })) });
    teachingAccount.deleteMany.mockReturnValue({ session: jest.fn(async () => ({ deletedCount: 0 })) });
    const response = await DELETE(request({ confirm: "DELETE CLASS-TEST", acknowledgeIrreversible: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ deleted: true, attemptsDeleted: 1,
      studentAccountsDeleted: 1, auditStatus: "verified" });
    expect(teachingClass.updateOne).toHaveBeenCalledWith({ _id: classId, active: false },
      expect.objectContaining({ $set: expect.objectContaining({ "deletionAudit.status": "verification_pending" }) }));
  });
});
