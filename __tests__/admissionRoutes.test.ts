/** Synthetic admission lifecycle on in-memory mocks; no DB or real credentials. */
import { NextRequest } from "next/server";
import { POST as provision, GET as lookup } from "@/app/api/teaching/admissions/route";
import { POST as claim } from "@/app/api/research/admission/claim/route";
import { POST as withdraw } from "@/app/api/research/admission/withdraw/route";
import { assessmentTeacher } from "@/lib/assessmentTeacherAuth";
import { admissionModel, admissionClaimBucket } from "@/lib/admissionStore";
import { assessmentModels } from "@/lib/assessmentStore";
import { verifyBaselineCredential, type AdmissionEvidence } from "@/lib/admission";

jest.mock("@/lib/assessmentTeacherAuth", () => ({ assessmentTeacher: jest.fn() }));
jest.mock("@/lib/admissionStore", () => ({ admissionModel: jest.fn(), admissionClaimBucket: jest.fn(),
  publicAdmission: (a: any) => ({ admissionId: a.admissionId, participantCode: a.participantCode, ageGroup: a.ageGroup, status: a.status, revision: a.revision }) }));
jest.mock("@/lib/assessmentStore", () => ({ assessmentModels: jest.fn() }));

type Row = Record<string, any>;
let rows: Row[], Model: Row, PlanModel: Row, plan: Row | null, attempts: number, session: Row;
const priorEnv = { research: process.env.DART_RESEARCH_ENABLED, admission: process.env.RESEARCH_ADMISSION_ENABLED, secret: process.env.ADMISSION_TOKEN_SECRET };
function query(value: unknown) { const q: Row = { session: jest.fn(() => q), select: jest.fn(() => q), lean: jest.fn(async () => value) }; return q; }
function matches(row: Row, filter: Row) {
  return Object.entries(filter).every(([key, expected]) => {
    if (expected && typeof expected === "object") {
      if ("$exists" in expected) return (row[key] !== undefined) === expected.$exists;
      if ("$gt" in expected) return new Date(row[key]) > new Date(expected.$gt);
      if ("$in" in expected) return expected.$in.includes(row[key]);
    }
    return row[key] === expected;
  });
}
function request(path: string, body: Row, token?: string, origin = "http://localhost") {
  return new NextRequest(`http://localhost${path}`, { method: "POST", headers: {
    origin, "content-type": "application/json", "x-real-ip": "192.0.2.22", ...(token ? { authorization: `Bearer ${token}` } : {}),
  }, body: JSON.stringify(body) });
}
function evidence(): AdmissionEvidence { return { protocolVersion: "synthetic-protocol", ageRecordRef: "synthetic-age-ref", ageCheckedAt: "2026-01-01T00:00:00Z",
  sitePermissionRef: "synthetic-site-ref", ethicsDispositionRef: "synthetic-ethics-ref", consentVersion: "synthetic-consent", consentAt: "2026-01-01T00:00:00Z",
  guardianConsentRef: "synthetic-guardian-ref", childAssentRef: "synthetic-assent-ref" }; }
async function invite() {
  const response = await provision(request("/api/teaching/admissions", { action: "invite", ageGroup: "g7_9", evidence: evidence(), confirmExternalRecords: true,
    inviteExpiresAt: "2026-01-03T00:00:00Z", credentialHours: 4 }));
  expect(response.status).toBe(200); const body = await response.json();
  plan = { _id: "synthetic-plan", participantCode: body.participantCode, ageGroup: "g7_9", baselineClosesAt: "2026-01-03T00:00:00Z",
    approvedAt: "2026-01-01T00:00:00Z", approvedBy: "synthetic-teacher", milestoneSource: "synthetic-explicit-plan",
    immediateWindowHours: 24, delayedAfterHours: 72, delayedWindowHours: 24, revision: 1 };
  return body;
}
async function claimInvitation(invitation: string) { return claim(request("/api/research/admission/claim", { invitation })); }

beforeEach(() => {
  jest.clearAllMocks(); jest.useFakeTimers(); jest.setSystemTime(new Date("2026-01-02T00:00:00Z"));
  process.env.DART_RESEARCH_ENABLED = "true"; process.env.RESEARCH_ADMISSION_ENABLED = "true";
  process.env.ADMISSION_TOKEN_SECRET = "synthetic-admission-route-secret-000000000000000";
  (assessmentTeacher as jest.Mock).mockResolvedValue({ sub: "synthetic-teacher" });
  rows = []; plan = null; attempts = 0;
  session = { endSession: jest.fn(async () => undefined), withTransaction: jest.fn(async (cb: () => Promise<unknown>) => {
    const before = structuredClone(rows); try { return await cb(); } catch (e) { rows = before; throw e; }
  }) };
  Model = {
    db: { startSession: jest.fn(async () => session) },
    findOne: jest.fn((filter: Row) => query(rows.find(row => matches(row, filter)) ?? null)),
    create: jest.fn(async (input: Row) => { const row = { ...structuredClone(input), _id: `synthetic-row-${rows.length}` }; rows.push(row); return row; }),
    updateOne: jest.fn(async (filter: Row, update: Row) => {
      const row = rows.find(candidate => matches(candidate, filter)); if (!row) return { matchedCount: 0, modifiedCount: 0 };
      Object.assign(row, structuredClone(update.$set ?? {}));
      for (const key of Object.keys(update.$unset ?? {})) delete row[key];
      for (const [key, increment] of Object.entries(update.$inc ?? {})) row[key] = (row[key] ?? 0) + Number(increment);
      for (const [key, event] of Object.entries(update.$push ?? {})) { row[key] ??= []; row[key].push(structuredClone(event)); }
      return { matchedCount: 1, modifiedCount: 1 };
    }),
  };
  (admissionModel as jest.Mock).mockResolvedValue(Model);
  (admissionClaimBucket as jest.Mock).mockResolvedValue({ findOneAndUpdate: jest.fn(() => query({ attempts: ++attempts })) });
  PlanModel = { findOne: jest.fn((filter: Row) => query(plan && matches(plan, filter) ? plan : null)),
    updateOne: jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })) };
  (assessmentModels as jest.Mock).mockResolvedValue({ Plan: PlanModel });
});
afterEach(() => { jest.useRealTimers(); });
afterAll(() => {
  for (const [key, value] of [["DART_RESEARCH_ENABLED", priorEnv.research], ["RESEARCH_ADMISSION_ENABLED", priorEnv.admission], ["ADMISSION_TOKEN_SECRET", priorEnv.secret]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("teacher authentication and origin guard run before admission storage", async () => {
  (assessmentTeacher as jest.Mock).mockResolvedValue(null);
  expect((await provision(request("/api/teaching/admissions", {}))).status).toBe(403);
  expect((await lookup(new NextRequest("http://localhost/api/teaching/admissions?code=synthetic"))).status).toBe(403);
  expect(admissionModel).not.toHaveBeenCalled();
  (assessmentTeacher as jest.Mock).mockResolvedValue({ sub: "synthetic-teacher" });
  expect((await provision(request("/api/teaching/admissions", {}, undefined, "https://foreign.invalid"))).status).toBe(403);
  expect(admissionModel).not.toHaveBeenCalled();
});
test("provisioning gate and claim research gate default off before storage", async () => {
  delete process.env.RESEARCH_ADMISSION_ENABLED;
  expect((await provision(request("/api/teaching/admissions", {}))).status).toBe(409);
  expect(admissionModel).not.toHaveBeenCalled();
  expect((await claimInvitation("x".repeat(43))).status).toBe(404);
  expect(admissionClaimBucket).not.toHaveBeenCalled();
});
test("invitation stores digest and evidence references without participant scores, CEFR or condition", async () => {
  const body = await invite();
  expect(rows).toHaveLength(1); expect(rows[0].invitationDigest).not.toBe(body.invitation);
  expect(rows[0]).not.toHaveProperty("invitation");
  for (const field of ["pretestScore", "cefrLevel", "condition", "score", "guardianName", "studentName"]) expect(rows[0]).not.toHaveProperty(field);
  expect(rows[0].provisionedBy).toBe("synthetic-teacher");
});
test("one-time claim returns only baseline credential and repeated claim is denied", async () => {
  const body = await invite(); const response = await claimInvitation(body.invitation);
  expect(response.status).toBe(200); const claimed = await response.json();
  expect(claimed.scope).toBe("baseline-only");
  expect(verifyBaselineCredential(claimed.baselineToken)).toMatchObject({ epoch: 1, purpose: "baseline-only", admissionId: rows[0].admissionId });
  expect(rows[0].status).toBe("claimed"); expect(rows[0]).not.toHaveProperty("invitationDigest");
  expect(claimed).not.toHaveProperty("condition"); expect(claimed).not.toHaveProperty("cefrLevel"); expect(claimed).not.toHaveProperty("score");
  expect((await claimInvitation(body.invitation)).status).toBe(403);
});
test("claim needs a baseline plan and does not consume invitation when it is missing", async () => {
  const body = await invite(); plan = null;
  expect((await claimInvitation(body.invitation)).status).toBe(409);
  expect(rows[0].status).toBe("invited"); expect(rows[0].invitationDigest).toBeDefined();
});
test("malformed full assessment plan blocks claim without consuming invitation", async () => {
  const body = await invite(); plan!.immediateWindowHours = 0;
  expect((await claimInvitation(body.invitation)).status).toBe(409);
  expect(rows[0].status).toBe("invited"); expect(rows[0].invitationDigest).toBeDefined();
  expect(Model.updateOne).not.toHaveBeenCalled();
});
test("plan revision write-lock failure blocks claim without consuming invitation", async () => {
  const body = await invite(); PlanModel.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0 });
  expect((await claimInvitation(body.invitation)).status).toBe(409);
  expect(PlanModel.updateOne).toHaveBeenCalledWith({ _id: plan!._id, revision: 1 }, { $inc: { useChecks: 1 } }, { session });
  expect(rows[0].status).toBe("invited"); expect(rows[0].invitationDigest).toBeDefined();
  expect(Model.updateOne).not.toHaveBeenCalled();
});
test("claim rate limit returns 429 before admission lookup", async () => {
  attempts = 8;
  expect((await claimInvitation("x".repeat(43))).status).toBe(429);
  expect(admissionModel).not.toHaveBeenCalled(); expect(assessmentModels).not.toHaveBeenCalled();
});
test("reissue increments epoch, invalidates old credential through DB, and new credential can withdraw", async () => {
  const body = await invite(); const firstClaim = await (await claimInvitation(body.invitation)).json();
  const reissue = await provision(request("/api/teaching/admissions", { action: "reissue", participantCode: body.participantCode, revision: rows[0].revision,
    inviteExpiresAt: "2026-01-03T00:00:00Z" }));
  expect(reissue.status).toBe(200); const fresh = await reissue.json();
  expect(rows[0].credentialEpoch).toBe(2);
  // Signature validity alone is not revocation; database epoch is authoritative.
  expect(verifyBaselineCredential(firstClaim.baselineToken)?.epoch).toBe(1);
  expect(await (await withdraw(request("/api/research/admission/withdraw", {}, firstClaim.baselineToken))).json()).toEqual({ success: false });
  expect(rows[0].status).toBe("invited");
  const second = await (await claimInvitation(fresh.invitation)).json();
  expect(verifyBaselineCredential(second.baselineToken)?.epoch).toBe(2);
  expect(await (await withdraw(request("/api/research/admission/withdraw", {}, second.baselineToken))).json()).toEqual({ success: true });
  expect(rows[0].status).toBe("withdrawn"); expect(rows[0].credentialEpoch).toBe(3);
});
test("revocation blocks claim and stale revision cannot mutate admission", async () => {
  const body = await invite();
  expect((await provision(request("/api/teaching/admissions", { action: "revoke", participantCode: body.participantCode, revision: 99 }))).status).toBe(409);
  expect(rows[0].status).toBe("invited");
  expect((await provision(request("/api/teaching/admissions", { action: "revoke", participantCode: body.participantCode, revision: rows[0].revision }))).status).toBe(200);
  expect(rows[0].status).toBe("revoked"); expect((await claimInvitation(body.invitation)).status).toBe(403);
});
test("withdrawal rejects guest before storage", async () => {
  expect((await withdraw(request("/api/research/admission/withdraw", {}))).status).toBe(401);
  expect(admissionModel).not.toHaveBeenCalled();
});
