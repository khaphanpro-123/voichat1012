jest.mock("@/lib/teachingDb", () => ({ getTeachingModels: jest.fn() }));
jest.mock("bcryptjs", () => ({ compare: jest.fn(async () => true) }));

describe("teaching-only class code authentication (synthetic fixtures)", () => {
  const classId = "0123456789abcdef01234567";
  const accountId = "abcdef0123456789abcdef01";
  const savedFlag = process.env.CLASSROOM_PILOT_ENABLED;
  const savedClass = process.env.CLASSROOM_PILOT_CLASS_ID;
  let auth: typeof import("@/lib/teachingAuth");
  let classroom: any, account: any, classModel: any, accountModel: any, db: any, compare: any;
  const credentials = { classCode: "CLASS-TEST", accountCode: "S01", secret: "synthetic-private-secret-32-characters" };

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    process.env.CLASSROOM_PILOT_ENABLED = "true";
    process.env.CLASSROOM_PILOT_CLASS_ID = classId;
    classroom = { _id: classId, grade: 7, maxStudents: 39, active: true };
    account = { _id: accountId, classId, accountCode: "S01", role: "student", secretHash: "synthetic-hash", active: true };
    classModel = { findOne: jest.fn() };
    accountModel = { findOne: jest.fn() };
    db = require("@/lib/teachingDb").getTeachingModels;
    db.mockResolvedValue({ TeachingClass: classModel, TeachingAccount: accountModel });
    compare = require("bcryptjs").compare;
    compare.mockResolvedValue(true);
    classModel.findOne.mockImplementation((query: any) => ({ lean: async () =>
      query.active === true && classroom?.active !== true ? null : classroom }));
    accountModel.findOne.mockImplementation(() => ({
      select: () => ({ lean: async () => account }), lean: async () => account,
    }));
    auth = require("@/lib/teachingAuth");
  });

  afterAll(() => {
    if (savedFlag === undefined) delete process.env.CLASSROOM_PILOT_ENABLED;
    else process.env.CLASSROOM_PILOT_ENABLED = savedFlag;
    if (savedClass === undefined) delete process.env.CLASSROOM_PILOT_CLASS_ID;
    else process.env.CLASSROOM_PILOT_CLASS_ID = savedClass;
  });

  it.each([undefined, "false", "TRUE"])("refuses disabled classroom configuration (%s) before DB", async (flag) => {
    if (flag === undefined) delete process.env.CLASSROOM_PILOT_ENABLED;
    else process.env.CLASSROOM_PILOT_ENABLED = flag;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    expect(db).not.toHaveBeenCalled();
  });

  it("requires one explicitly pinned valid class id", async () => {
    delete process.env.CLASSROOM_PILOT_CLASS_ID;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    expect(db).not.toHaveBeenCalled();
  });

  it("uses a stable account identity and never accepts role/id claims from the pupil", async () => {
    const result = await auth.authorizeTeachingAccount({ ...credentials, role: "admin", id: "victim", classId: "other" });
    expect(result).toEqual({ id: `teaching:${accountId}`, name: "S01", role: "user",
      teachingAccountId: accountId, classId, teachingRole: "student" });
    expect(result).not.toHaveProperty("email");
    expect(classModel.findOne).toHaveBeenCalledWith({ _id: classId, classCode: "CLASS-TEST" });
    expect(accountModel.findOne).toHaveBeenCalledWith({ classId, accountCode: "S01", active: true });
  });

  it.each(["class", "account", "secret"])("fails generically for an invalid %s", async (failure) => {
    if (failure === "class") classroom = null;
    if (failure === "account") account = null;
    if (failure === "secret") compare.mockResolvedValue(false);
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
  });

  it("requires an individual high-entropy secret rather than class/student codes alone", async () => {
    expect(await auth.authorizeTeachingAccount({ ...credentials, secret: "1234" })).toBeNull();
    expect(db).not.toHaveBeenCalled();
  });

  it("teacher role is class-scoped and does not become an administrator", async () => {
    account.role = "teacher";
    const result = await auth.authorizeTeachingAccount(credentials);
    expect(result?.role).toBe("user");
    expect(result?.teachingRole).toBe("teacher");
  });

  it("lets the teacher sign in again after closure for deletion recovery, while students stay locked out", async () => {
    classroom.active = false;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    account.role = "teacher";
    account.accountCode = "T01";
    const teacherCredentials = { ...credentials, accountCode: "T01" };
    const recovered = await auth.authorizeTeachingAccount(teacherCredentials);
    expect(recovered?.teachingRole).toBe("teacher");
    expect(await auth.getActiveTeachingIdentity(recovered)).toBeNull();
  });

  it("does not authorize an out-of-scope grade or 40-student configuration", async () => {
    classroom.grade = 10;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    classroom.grade = 7;
    classroom.maxStudents = 40;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
  });

  it.each([1, 2, 3, 4])("supports grade %i only inside the pinned teaching class", async grade => {
    classroom.grade = grade;
    const result = await auth.authorizeTeachingAccount(credentials);
    expect(result?.teachingRole).toBe("student");
    expect((await auth.getActiveTeachingIdentity(result))?.grade).toBe(grade);
    expect(await auth.getActiveTeachingIdentity({ ...result, classId: "another-class" })).toBeNull();
  });

  it.each([0, 5, 10, 1.5, "1"])("rejects unsupported grade %s at login and membership refresh", async grade => {
    classroom.grade = grade;
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    expect(await auth.getActiveTeachingIdentity({ classId, teachingAccountId: accountId })).toBeNull();
  });

  it("caps repeated credential attempts within a process without writes", async () => {
    for (let i = 0; i < 10; i++) expect(await auth.authorizeTeachingAccount(credentials)).not.toBeNull();
    expect(await auth.authorizeTeachingAccount(credentials)).toBeNull();
    expect(accountModel.findOne).toHaveBeenCalledTimes(10);
  });

  it("revalidates active membership instead of trusting a stale JWT teacher role", async () => {
    const user = { teachingAccountId: accountId, classId, teachingRole: "teacher" };
    expect((await auth.getActiveTeachingIdentity(user))?.role).toBe("student");
    account = null;
    expect(await auth.getActiveTeachingIdentity(user)).toBeNull();
  });

  it("does not allow session class scope to be changed", async () => {
    expect(await auth.getActiveTeachingIdentity({ teachingAccountId: accountId, classId: "other" })).toBeNull();
    expect(db).not.toHaveBeenCalled();
  });
});
