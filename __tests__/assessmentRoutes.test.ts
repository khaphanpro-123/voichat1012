/** Route contract checks on synthetic in-memory models; no database or model calls. */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/research/assessments/route";
import { verifyRequest } from "@/lib/participantAuth";
import { getResearchModels } from "@/lib/researchDbModels";
import { assessmentModels } from "@/lib/assessmentStore";
import { verifyBaselineCredential } from "@/lib/admission";
import { admissionModel } from "@/lib/admissionStore";
import { getAgeAssessment, hashAssessmentForm, type AssessmentStage } from "@/lib/ageAssessments";

jest.mock("@/lib/participantAuth", () => ({ verifyRequest: jest.fn() }));
jest.mock("@/lib/researchDbModels", () => ({ getResearchModels: jest.fn() }));
jest.mock("@/lib/assessmentStore", () => ({ assessmentModels: jest.fn() }));
jest.mock("@/lib/admission", () => ({ verifyBaselineCredential: jest.fn() }));
jest.mock("@/lib/admissionStore", () => ({ admissionModel: jest.fn() }));
// Curriculum linkage is separately unit-tested; these tests isolate route
// receipt, authorization and chronology behavior.
jest.mock("@/lib/assessmentCurriculum", () => ({ requireAssessmentCurriculum: jest.fn(async () => undefined) }));

type Row = Record<string, any>;
let person: Row, plan: Row, receipts: Row[], approvalStatus: string, approvalRevision: number;
let Participant: Row, Approval: Row, Plan: Row, Receipt: Row, session: Row, Admission: Row, admission: Row;
const participantCode = "synthetic-participant";
const oldResearchFlag = process.env.DART_RESEARCH_ENABLED;
const oldStorageFlag = process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES;
const oldAdmissionFlag = process.env.RESEARCH_ADMISSION_ENABLED;

function chain(value: unknown) { const q: Row = { session: jest.fn(() => q), lean: jest.fn(async () => value) }; return q; }
function matches(row: Row, filter: Row) {
  return Object.entries(filter).every(([key, expected]) => {
    if (expected && typeof expected === "object" && "$exists" in expected) return (row[key] !== undefined) === expected.$exists;
    if (expected && typeof expected === "object" && "$gt" in expected) return new Date(row[key]) > new Date(expected.$gt);
    return row[key] === expected;
  });
}
async function call(body: Row) {
  return POST(new NextRequest("http://localhost/api/research/assessments", {
    method: "POST", headers: { authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}
async function issue(stage: AssessmentStage = "A") {
  const response = await call({ action: "issue", stage });
  expect(response.status).toBe(200);
  return response.json();
}
function answers(stage: AssessmentStage = "A") {
  return getAgeAssessment("g7_9", stage).items.map(item => ({ itemId: item.itemId,
    response: item.answerKey ?? item.acceptedResponses?.[0] ?? "Synthetic response awaiting a human rating." }));
}

beforeEach(() => {
  jest.clearAllMocks(); jest.useFakeTimers(); jest.setSystemTime(new Date("2026-01-02T00:00:00Z"));
  process.env.DART_RESEARCH_ENABLED = "true"; process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES = "true";
  process.env.RESEARCH_ADMISSION_ENABLED = "true";
  (verifyBaselineCredential as jest.Mock).mockReturnValue(null);
  (verifyRequest as jest.Mock).mockReturnValue(participantCode);
  person = { participantCode, ageGroup: "g7_9", condition: "dart" };
  plan = { _id: "synthetic-plan", participantCode, ageGroup: "g7_9", approvedBy: "synthetic-teacher",
    approvedAt: "2026-01-01T00:00:00Z", baselineClosesAt: "2026-01-03T00:00:00Z",
    trainingCompletedAt: "2026-01-10T00:00:00Z", immediateWindowHours: 24, delayedAfterHours: 72,
    delayedWindowHours: 24, milestoneSource: "synthetic-explicit-milestone", revision: 1 };
  receipts = []; approvalStatus = "approved"; approvalRevision = 1;
  session = { endSession: jest.fn(async () => undefined), withTransaction: jest.fn(async (cb: () => Promise<unknown>) => {
    const original = structuredClone(receipts);
    try { return await cb(); } catch (e) { receipts = original; throw e; }
  }) };
  Participant = { findOne: jest.fn(() => chain(person)), updateOne: jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })) };
  admission = { _id: "synthetic-admission-row", admissionId: "synthetic-admission", participantCode,
    ageGroup: "g7_9", status: "claimed", credentialEpoch: 1, credentialExpiresAt: new Date("2026-01-02T20:00:00Z") };
  Admission = { findOne: jest.fn((filter: Row) => chain(matches(admission, filter) ? admission : null)),
    updateOne: jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })) };
  (admissionModel as jest.Mock).mockResolvedValue(Admission);
  Approval = { findOne: jest.fn(({ formId }: Row) => {
    const stage = formId.slice(-1) as AssessmentStage;
    const form = getAgeAssessment("g7_9", stage);
    return chain({ _id: `synthetic-approval-${stage}`, formId, formHash: hashAssessmentForm(form),
      status: approvalStatus, reviewedBy: "synthetic-teacher", revision: approvalRevision });
  }), updateOne: jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })) };
  Plan = { findOne: jest.fn(() => chain(plan)), updateOne: jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })) };
  Receipt = {
    db: { startSession: jest.fn(async () => session) },
    find: jest.fn((filter: Row) => chain(receipts.filter(row => matches(row, filter)))),
    findOne: jest.fn((filter: Row) => chain(receipts.find(row => matches(row, filter)) ?? null)),
    create: jest.fn(async (rows: Row[]) => {
      const stored = rows.map((row, i) => ({ ...structuredClone(row), _id: `synthetic-receipt-${receipts.length + i}` }));
      receipts.push(...stored); return stored;
    }),
    updateOne: jest.fn(async (filter: Row, update: Row) => {
      const row = receipts.find(candidate => matches(candidate, filter));
      if (!row) return { matchedCount: 0, modifiedCount: 0 };
      Object.assign(row, structuredClone(update.$set ?? {}));
      return { matchedCount: 1, modifiedCount: 1 };
    }),
  };
  (getResearchModels as jest.Mock).mockResolvedValue({ Participant });
  (assessmentModels as jest.Mock).mockResolvedValue({ Approval, Plan, Receipt });
});
afterEach(() => { jest.useRealTimers(); });
afterAll(() => {
  if (oldResearchFlag === undefined) delete process.env.DART_RESEARCH_ENABLED; else process.env.DART_RESEARCH_ENABLED = oldResearchFlag;
  if (oldStorageFlag === undefined) delete process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES; else process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES = oldStorageFlag;
  if (oldAdmissionFlag === undefined) delete process.env.RESEARCH_ADMISSION_ENABLED; else process.env.RESEARCH_ADMISSION_ENABLED = oldAdmissionFlag;
});

test("default off returns 404 and guest returns 401 before database access", async () => {
  delete process.env.DART_RESEARCH_ENABLED;
  expect((await call({ action: "issue", stage: "A" })).status).toBe(404);
  expect(verifyRequest).not.toHaveBeenCalled();
  expect(getResearchModels).not.toHaveBeenCalled(); expect(assessmentModels).not.toHaveBeenCalled();
  process.env.DART_RESEARCH_ENABLED = "true"; (verifyRequest as jest.Mock).mockReturnValue(null);
  expect((await call({ action: "issue", stage: "A" })).status).toBe(401);
  expect(getResearchModels).not.toHaveBeenCalled(); expect(assessmentModels).not.toHaveBeenCalled();
});

test("approved issue uses immutable full form and omits private keys and cued answers", async () => {
  const body = await issue();
  expect(body.form.items).toHaveLength(6);
  expect(receipts).toHaveLength(1);
  expect(receipts[0].formHash).toBe(hashAssessmentForm(getAgeAssessment("g7_9", "A")));
  expect(Approval.updateOne).toHaveBeenCalledWith(expect.objectContaining({ revision: 1, status: "approved" }), expect.anything(), { session });
  for (const item of body.form.items) {
    expect(item).not.toHaveProperty("answerKey"); expect(item).not.toHaveProperty("acceptedResponses");
    expect(item).not.toHaveProperty("targetSense"); expect(item.rubric).not.toHaveProperty("anchors");
    if (item.construct === "cued_recall") expect(item.targetWord).toBe("");
  }
  expect(session.endSession).toHaveBeenCalledTimes(1);
});

test.each(["pending", "revoked", "rejected"])("%s whole-form approval blocks issue", async status => {
  approvalStatus = status;
  expect((await call({ action: "issue", stage: "A" })).status).toBe(409);
  expect(Receipt.create).not.toHaveBeenCalled();
});

test("wrong-age plan and missing baseline block assessment issue", async () => {
  plan.ageGroup = "g15_16";
  expect((await call({ action: "issue", stage: "A" })).status).toBe(409);
  plan.ageGroup = "g7_9"; jest.setSystemTime(new Date("2026-01-13T01:00:00Z"));
  expect((await call({ action: "issue", stage: "C" })).status).toBe(409);
  expect(Receipt.create).not.toHaveBeenCalled();
});

test("submit requires server display event and leaves no stored responses on failure", async () => {
  const body = await issue();
  const response = await call({ action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "none" });
  expect(response.status).toBe(409); expect(receipts[0]).not.toHaveProperty("responses");
});

test("full displayed submission stores manual-pending scores, exposes no feedback, and blocks duplicate", async () => {
  const body = await issue();
  expect((await call({ action: "display", receiptId: body.receiptId })).status).toBe(200);
  const payload = { action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "interface-only" };
  const response = await call(payload);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, status: "submitted", manualScoringRequired: true });
  expect(receipts[0].scoring.subscales.productive_use).toEqual({ points: null, maxPoints: 16, pending: 2 });
  expect(receipts[0].scoring.total).toBeNull(); expect(receipts[0].isActive).toBe(false);
  expect((await call(payload)).status).toBe(409);
});

test("changed approval revision invalidates previously issued receipt submission", async () => {
  const body = await issue(); await call({ action: "display", receiptId: body.receiptId });
  approvalRevision = 2;
  expect((await call({ action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "none" })).status).toBe(409);
  expect(receipts[0]).not.toHaveProperty("submittedAt");
});

test("receipt from a different assigned condition cannot be submitted", async () => {
  const body = await issue(); await call({ action: "display", receiptId: body.receiptId });
  person.condition = "hlr";
  const response = await call({ action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "none" });
  expect([403, 409]).toContain(response.status);
  expect(receipts[0]).not.toHaveProperty("submittedAt");
});

test("baseline from a different condition cannot unlock delayed assessment", async () => {
  const body = await issue(); await call({ action: "display", receiptId: body.receiptId });
  expect((await call({ action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "none" })).status).toBe(200);
  person.condition = "hlr"; jest.setSystemTime(new Date("2026-01-13T01:00:00Z"));
  expect((await call({ action: "issue", stage: "C" })).status).toBe(409);
  expect(receipts).toHaveLength(1);
});

test("withdrawn participant receives 403 before form access", async () => {
  person.dropoutAt = new Date("2026-01-01T12:00:00Z");
  expect((await call({ action: "issue", stage: "A" })).status).toBe(403);
  expect(Approval.findOne).not.toHaveBeenCalled(); expect(Receipt.create).not.toHaveBeenCalled();
});

test("concurrent withdrawal lock failure returns 403 before issuing an assessment", async () => {
  Participant.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0 });
  expect((await call({ action: "issue", stage: "A" })).status).toBe(403);
  expect(Participant.updateOne).toHaveBeenCalledWith(
    { participantCode, dropoutAt: { $exists: false } },
    { $inc: { assessmentUseChecks: 1 } }, { session },
  );
  expect(Receipt.create).not.toHaveBeenCalled();
  expect(Approval.findOne).not.toHaveBeenCalled();
});

test("response-storage flag must explicitly allow a displayed submission", async () => {
  const body = await issue(); await call({ action: "display", receiptId: body.receiptId });
  delete process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES;
  expect((await call({ action: "submit", receiptId: body.receiptId, responses: answers(), supportUsed: "none" })).status).toBe(409);
  expect(receipts[0]).not.toHaveProperty("responses");
});

test("revision lock failure prevents issue after eligibility read", async () => {
  Approval.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0 });
  expect((await call({ action: "issue", stage: "A" })).status).toBe(409);
  expect(Receipt.create).not.toHaveBeenCalled();
});

test("new approval supersedes unsubmitted active receipt with its new hash revision", async () => {
  const first = await issue(); approvalRevision = 2;
  const second = await issue();
  expect(second.receiptId).not.toBe(first.receiptId);
  expect(receipts).toHaveLength(2);
  expect(receipts[0].isActive).toBe(false); expect(receipts[0].closedReason).toBe("superseded-before-submission");
  expect(receipts[1].approvalRevision).toBe(2);
});

function baselineAuth() {
  (verifyRequest as jest.Mock).mockReturnValue(null);
  (verifyBaselineCredential as jest.Mock).mockReturnValue({ admissionId: admission.admissionId, epoch: 1, purpose: "baseline-only" });
}
test("baseline-only admission issues A without accessing or fabricating Participant", async () => {
  baselineAuth(); const response = await issue("A");
  expect(response.form.stage).toBe("A");
  expect(getResearchModels).not.toHaveBeenCalled(); expect(Participant.findOne).not.toHaveBeenCalled();
  expect(receipts[0]).toMatchObject({ subjectType: "admission", admissionId: admission.admissionId, admissionEpoch: 1, condition: "unallocated" });
  expect(receipts[0]).not.toHaveProperty("cefrLevel"); expect(receipts[0]).not.toHaveProperty("pretestScore");
});
test.each(["B", "C"])("baseline-only admission cannot issue %s", async stage => {
  baselineAuth(); expect((await call({ action: "issue", stage })).status).toBe(403);
  expect(Receipt.create).not.toHaveBeenCalled(); expect(getResearchModels).not.toHaveBeenCalled();
});
test.each(["revoked", "withdrawn", "old-epoch"])("%s admission credential is denied by stored authority", async state => {
  baselineAuth(); if (state === "old-epoch") admission.credentialEpoch = 2; else admission.status = state;
  expect((await call({ action: "issue", stage: "A" })).status).toBe(403);
  expect(Receipt.create).not.toHaveBeenCalled();
});
test("admission feature gate blocks baseline credentials while legacy participant route remains available", async () => {
  delete process.env.RESEARCH_ADMISSION_ENABLED; baselineAuth();
  expect((await call({ action: "issue", stage: "A" })).status).toBe(403);
  expect(admissionModel).not.toHaveBeenCalled(); expect(getResearchModels).not.toHaveBeenCalled();
  (verifyRequest as jest.Mock).mockReturnValue(participantCode);
  expect((await call({ action: "issue", stage: "A" })).status).toBe(200);
  expect(Participant.findOne).toHaveBeenCalled();
});
