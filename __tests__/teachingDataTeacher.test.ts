jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
// Integration adaptation: this access-control unit must not initialize the
// application's hardened server-only Mongo module through NextAuth options.
jest.mock("@/lib/authOptions", () => ({ authOptions: {} }));
jest.mock("@/lib/teachingAuth", () => ({ configuredTeachingClass: jest.fn(), getActiveTeachingIdentity: jest.fn() }));
jest.mock("@/lib/teachingDb", () => ({ getTeachingModels: jest.fn() }));

import { getServerSession } from "next-auth";
import { configuredTeachingClass } from "@/lib/teachingAuth";
import { getTeachingModels } from "@/lib/teachingDb";
import { getTeachingDataTeacher } from "@/lib/teachingAccess";

const classId = "0123456789abcdef01234567";
const accountId = "abcdefabcdefabcdefabcdef";
const session = getServerSession as jest.Mock;
const configured = configuredTeachingClass as jest.Mock;
const models = getTeachingModels as jest.Mock;
const classroom = { findOne: jest.fn() };
const accounts = { findOne: jest.fn() };

describe("teacher deletion access after class closure", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    configured.mockReturnValue(classId);
    session.mockResolvedValue({ user: { classId, teachingAccountId: accountId, teachingRole: "teacher" } });
    models.mockResolvedValue({ TeachingClass: classroom, TeachingAccount: accounts });
    classroom.findOne.mockReturnValue({ lean: async () => ({ classCode: "CLASS-TEST", active: false }) });
    accounts.findOne.mockReturnValue({ lean: async () => ({ _id: accountId, role: "teacher" }) });
  });

  it("permits only a live teacher account even after the class closes", async () => {
    expect(await getTeachingDataTeacher()).toMatchObject({ classId, accountId,
      classroom: { active: false } });
    expect(accounts.findOne).toHaveBeenCalledWith({ _id: accountId, classId,
      role: "teacher", active: true }, { role: 1 });
  });

  it("rejects a student token and a stale teacher account", async () => {
    session.mockResolvedValue({ user: { classId, teachingAccountId: accountId, teachingRole: "student" } });
    accounts.findOne.mockReturnValue({ lean: async () => null });
    expect(await getTeachingDataTeacher()).toBeNull();
    session.mockResolvedValue({ user: { classId, teachingAccountId: accountId, teachingRole: "teacher" } });
    expect(await getTeachingDataTeacher()).toBeNull();
  });

  it("does not touch DB for a disabled or foreign class", async () => {
    configured.mockReturnValue(null);
    expect(await getTeachingDataTeacher()).toBeNull();
    configured.mockReturnValue(classId);
    session.mockResolvedValue({ user: { classId: "ffffffffffffffffffffffff", teachingAccountId: accountId } });
    expect(await getTeachingDataTeacher()).toBeNull();
    expect(models).not.toHaveBeenCalled();
  });
});
