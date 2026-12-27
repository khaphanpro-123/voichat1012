/** Actual new service + route composition, backed only by synthetic in-memory
 * model mocks. It does not establish Mongo transaction/index behavior. */
import { NextRequest } from "next/server";
import { POST as teaching } from "@/app/api/teaching/study-allocation/route";
import { POST as assessment } from "@/app/api/research/assessments/route";
import { POST as handoff } from "@/app/api/research/study-access/claim/route";
import { POST as scheduleRoute } from "@/app/api/research/schedule/route";
import { POST as reviewRoute } from "@/app/api/research/review/route";
import { POST as legacyDecide } from "@/app/api/research/decide/route";
import { GET as legacyProgress } from "@/app/api/research/progress/route";
import { POST as legacyWithdraw } from "@/app/api/research/withdraw/route";
import { POST as legacyGenerate } from "@/app/api/retrieval-task/generate/route";
import { generateRetrievalTask } from "@/lib/retrievalTaskGenerator";
import { issueStudyPractice, submitStudyPractice, scoreStudyPractice } from "@/lib/studyPractice";
import { allocateStudy, completeStudyPractice, changeStudyAccess } from "@/lib/studyAllocation";
import { STUDY_FEATURE_NAMES, type StudyProtocolManifest } from "@/lib/studyProtocol";
import { getAgeVocabulary } from "@/lib/ageVocabularyBank";
import { getAgeAssessment, hashAssessmentForm } from "@/lib/ageAssessments";
import { materialHash } from "@/lib/materialApproval";
import { issueBaselineCredential } from "@/lib/admission";
import { getResearchModels } from "@/lib/researchDbModels";
import { admissionModel, admissionClaimBucket } from "@/lib/admissionStore";
import { assessmentModels } from "@/lib/assessmentStore";
import { studyModels } from "@/lib/studyStore";
import { materialReviewModel, reviewScope } from "@/lib/materialApprovalStore";
import { assessmentTeacher } from "@/lib/assessmentTeacherAuth";
import { buildStudyExport } from "@/lib/studyExport";
jest.mock("@/lib/researchDbModels", () => ({ getResearchModels: jest.fn() }));
jest.mock("@/lib/researchDb", () => ({ connectResearchDB: jest.fn(async () => ({})) }));
jest.mock("@/lib/retrievalTaskGenerator", () => ({ generateRetrievalTask: jest.fn() }));
jest.mock("@/lib/admissionStore", () => ({ admissionModel: jest.fn(), admissionClaimBucket: jest.fn() }));
jest.mock("@/lib/assessmentStore", () => ({ assessmentModels: jest.fn() }));
jest.mock("@/lib/materialApprovalStore", () => ({ materialReviewModel: jest.fn(), reviewScope: jest.fn() }));
jest.mock("@/lib/assessmentTeacherAuth", () => ({ assessmentTeacher: jest.fn() }));
jest.mock("@/lib/studyStore", () => ({ ...jest.requireActual("@/lib/studyStore"), studyModels: jest.fn() }));
type Row = Record<string, any>;
// Node structuredClone returns Date objects from another VM realm in Jest.
// Keep model Date values in the test realm, as real mongoose lean dates are.
function clone<T>(value: T): T {
  if (Object.prototype.toString.call(value) === "[object Date]") return new Date((value as any).getTime()) as T;
  if (Array.isArray(value)) return value.map(clone) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,clone(v)])) as T;
  return value;
}
let tables: Record<string, Row[]>, m: Row, manifest: StudyProtocolManifest, lastTransactionError: string | null;
const teacher = "synthetic-teacher", code = "A-synthetic", admissionId = "synthetic-admission";
const envNames = ["DART_RESEARCH_ENABLED", "RESEARCH_LONGITUDINAL_ENABLED", "RESEARCH_ADMISSION_ENABLED", "RESEARCH_MONGO_URI", "RESEARCH_MONGO_DB", "RESEARCH_SALT", "ADMISSION_TOKEN_SECRET", "ASSESSMENT_ALLOW_TEXT_RESPONSES"];
const oldEnv = Object.fromEntries(envNames.map(key => [key, process.env[key]]));
function matches(row: Row, filter: Row): boolean { return Object.entries(filter).every(([key, expected]) => {
  if (expected && typeof expected === "object" && !(expected instanceof Date)) {
    return Object.entries(expected).every(([op, value]) => op === "$exists" ? (row[key] !== undefined) === value : op === "$gt" ? new Date(row[key]) > new Date(value as any) : op === "$gte" ? new Date(row[key]) >= new Date(value as any) : op === "$lt" ? new Date(row[key]) < new Date(value as any) : op === "$lte" ? new Date(row[key]) <= new Date(value as any) : op === "$in" ? (value as any[]).includes(row[key]) : false);
  } return row[key] === expected;
}); }
function query(value: unknown) { const q: Row = { session: () => q, select: () => q, lean: async () => clone(value) }; return q; }
function model(name: string) {
  tables[name] ??= [];
  const update = (filter: Row, change: Row, upsert = false) => {
    let row = tables[name].find(x => matches(x, filter)); if (!row && upsert) { row = { ...filter, _id: `${name}-${tables[name].length}` }; tables[name].push(row); }
    if (!row) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(row, clone(change.$set ?? {}));
    for (const key of Object.keys(change.$unset ?? {})) delete row[key];
    for (const [key, value] of Object.entries(change.$inc ?? {})) row[key] = (row[key] ?? 0) + Number(value);
    for (const [key, value] of Object.entries(change.$push ?? {})) { row[key] ??= []; row[key].push(clone(value)); }
    return { matchedCount: 1, modifiedCount: 1 };
  };
  return { db: { startSession: async () => ({ endSession: async () => undefined, withTransaction: async (cb: () => Promise<unknown>) => {
    const snapshot = clone(tables); try { return await cb(); } catch (e) { lastTransactionError = (e as Error).message; tables = snapshot; throw e; }
  } }) }, find: (f: Row) => query(tables[name].filter(r => matches(r, f))), findOne: (f: Row) => query(tables[name].find(r => matches(r, f)) ?? null),
    create: async (inputs: Row[] | Row) => {
      const created = (Array.isArray(inputs) ? inputs : [inputs]).map(input => ({ ...clone(input), _id: `${name}-${tables[name].length}`, createdAt: new Date() }));
      tables[name].push(...created); return Array.isArray(inputs) ? created : created[0];
    }, updateOne: async (f: Row, u: Row, options?: Row) => update(f, u, options?.upsert),
    updateMany: async (f: Row, u: Row) => { const rows = tables[name].filter(r => matches(r, f)); rows.forEach(r => update({ _id: r._id }, u)); return { modifiedCount: rows.length }; },
  };
}
function req(path: string, body: Row, token?: string) { return new NextRequest(`http://localhost${path}`, { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); }
function evidence() { return { protocolVersion: "synthetic-v1", ageRecordRef: "synthetic-age", ageCheckedAt: "2026-01-01T00:00:00Z", sitePermissionRef: "synthetic-site", ethicsDispositionRef: "synthetic-ethics", consentVersion: "synthetic-consent", consentAt: "2026-01-01T00:00:00Z", guardianConsentRef: "synthetic-guardian", childAssentRef: "synthetic-assent" }; }
beforeEach(() => {
  jest.clearAllMocks(); jest.useFakeTimers(); jest.setSystemTime(new Date("2026-01-02T08:00:00Z"));
  process.env.DART_RESEARCH_ENABLED = "true"; process.env.RESEARCH_LONGITUDINAL_ENABLED = "true"; process.env.RESEARCH_ADMISSION_ENABLED = "true";
  process.env.RESEARCH_MONGO_URI = "mongodb://synthetic.invalid/research_only"; process.env.RESEARCH_MONGO_DB = "research_only";
  process.env.RESEARCH_SALT = "synthetic-study-test-salt-000000000000000000"; process.env.ADMISSION_TOKEN_SECRET = "synthetic-admission-test-key-000000000000000"; process.env.ASSESSMENT_ALLOW_TEXT_RESPONSES = "true";
  tables = {}; m = {}; lastTransactionError = null;
  for (const name of ["Protocol", "Allocation", "PracticeResponse", "Participant", "Admission", "Plan", "Receipt", "Approval", "ReviewLog", "ResearchDecisionReceipt", "ResearchTimingState", "DecisionLog", "Material"]) m[name] = model(name);
  (getResearchModels as jest.Mock).mockResolvedValue(m); (studyModels as jest.Mock).mockResolvedValue(m); (assessmentModels as jest.Mock).mockResolvedValue(m);
  (admissionModel as jest.Mock).mockResolvedValue(m.Admission); (admissionClaimBucket as jest.Mock).mockResolvedValue({ findOneAndUpdate: () => query({ attempts: 1 }) });
  (materialReviewModel as jest.Mock).mockResolvedValue(m.Material); (reviewScope as jest.Mock).mockImplementation(ageGroup => ({ ageGroup })); (assessmentTeacher as jest.Mock).mockResolvedValue({ sub: teacher });
  const words = getAgeVocabulary("g7_9");
  tables.Material = words.map((w, i) => ({ _id: `material-${i}`, itemId: w.id, ageGroup: w.ageGroup, contentHash: materialHash(w), status: "approved", revision: 1, reviewedBy: teacher, reviewedAt: new Date("2026-01-01T00:00:00Z"), allowedTypes: [0, 1, 2, 3], tasks: [0, 1, 2, 3].map(type => ({ type, prompt: `Synthetic practice ${w.word} type ${type}`, expectedAnswer: w.word, ...(type === 0 ? { options: [w.word, "synthetic-wrong-1", "synthetic-wrong-2", "synthetic-wrong-3"] } : {}) })) }));
  tables.Admission = [{ _id: "admission-row", admissionId, participantCode: code, ageGroup: "g7_9", status: "claimed", credentialEpoch: 1, credentialExpiresAt: new Date("2026-01-02T20:00:00Z"), revision: 1, provisionedBy: teacher, evidence: evidence() }];
  tables.Plan = [{ _id: "plan-row", participantCode: code, ageGroup: "g7_9", approvedAt: new Date("2026-01-01T00:00:00Z"), approvedBy: teacher, baselineClosesAt: new Date("2026-01-02T09:00:00Z"), immediateWindowHours: 24, delayedAfterHours: 72, delayedWindowHours: 24, milestoneSource: "synthetic-milestone", revision: 1,
    curriculumLinks: words.map(w => ({ targetId: w.targetId, materialItemId: w.id, materialSenseId: w.senseId, materialRevision: 1, confirmedSense: w.viDefinition, senseConfirmedBy: teacher, senseConfirmedAt: new Date("2026-01-01T00:00:00Z") })) }];
  tables.Approval = (["A", "B", "C"] as const).map(stage => { const f = getAgeAssessment("g7_9", stage); return { _id: `form-${stage}`, formId: f.formId, formHash: hashAssessmentForm(f), status: "approved", revision: 1, reviewedBy: teacher }; });
  manifest = { protocolId: "synthetic-protocol", version: "synthetic-v1", ageGroup: "g7_9", design: "matched-when-hlr-dart", allocation: { method: "external-sequence-attested", sequenceRef: "synthetic-external-sequence" }, commonWhat: "least-completed-due", commonHow: { taskCycle: [0, 1] }, features: { policy: "omit-unmeasured-zero", names: [...STUDY_FEATURE_NAMES] },
    weights: { theta: [1, 0, 0, .2, .1, 0], alpha: .5, provenanceRef: "synthetic-not-trained", status: "candidate-unvalidated" }, timing: { targetRecall: .8, minIntervalHours: 1, maxIntervalHours: 48, firstIntervalHours: 1 }, practice: { minimumCompletedPerItem: 1 }, assessment: { immediateWindowHours: 24, delayedAfterHours: 72, delayedWindowHours: 24, delayedAnchor: "practice-completed" },
    materials: words.map(w => ({ itemId: w.id, senseId: w.senseId, contentHash: materialHash(w), revision: 1 })), forms: { A: hashAssessmentForm(getAgeAssessment("g7_9", "A")), B: hashAssessmentForm(getAgeAssessment("g7_9", "B")), C: hashAssessmentForm(getAgeAssessment("g7_9", "C")) } };
});
afterEach(() => jest.useRealTimers());
afterAll(() => envNames.forEach(key => { if (oldEnv[key] === undefined) delete process.env[key]; else process.env[key] = oldEnv[key]; }));
function useAge(age: StudyProtocolManifest["ageGroup"]) {
  const words = getAgeVocabulary(age);
  tables.Material = words.map((w, i) => ({ _id: `material-${i}`, itemId: w.id, ageGroup: age, contentHash: materialHash(w), status: "approved", revision: 1,
    reviewedBy: teacher, reviewedAt: new Date("2026-01-01T00:00:00Z"), allowedTypes: [0, 1, 2, 3], tasks: [0, 1, 2, 3].map(type => ({ type, prompt: `Synthetic practice ${w.word} type ${type}`, expectedAnswer: w.word, ...(type === 0 ? { options: [w.word, "synthetic-wrong-1", "synthetic-wrong-2", "synthetic-wrong-3"] } : {}) })) }));
  tables.Admission[0].ageGroup = age;
  if (age === "g18_19") { const { guardianConsentRef: _g, childAssentRef: _a, ...rest } = evidence(); tables.Admission[0].evidence = { ...rest, adultConsentRef: "synthetic-adult-consent" }; }
  tables.Plan[0].ageGroup = age;
  tables.Plan[0].curriculumLinks = words.map(w => ({ targetId: w.targetId, materialItemId: w.id, materialSenseId: w.senseId, materialRevision: 1, confirmedSense: w.viDefinition, senseConfirmedBy: teacher, senseConfirmedAt: new Date("2026-01-01T00:00:00Z") }));
  tables.Approval = (["A", "B", "C"] as const).map(stage => { const f = getAgeAssessment(age, stage); return { _id: `form-${stage}`, formId: f.formId, formHash: hashAssessmentForm(f), status: "approved", revision: 1, reviewedBy: teacher }; });
  manifest.ageGroup = age; manifest.materials = words.map(w => ({ itemId: w.id, senseId: w.senseId, contentHash: materialHash(w), revision: 1 }));
  manifest.forms = { A: hashAssessmentForm(getAgeAssessment(age, "A")), B: hashAssessmentForm(getAgeAssessment(age, "B")), C: hashAssessmentForm(getAgeAssessment(age, "C")) };
}
function responses(stage: "A" | "B" | "C") { return getAgeAssessment(manifest.ageGroup, stage).items.map(i => ({ itemId: i.itemId, response: i.answerKey ?? i.acceptedResponses?.[0] ?? "Synthetic manual response." })); }
async function finishAssessment(stage: "A" | "B" | "C", token: string) {
  lastTransactionError = null;
  const issued = await assessment(req("/api/research/assessments", { action: "issue", stage }, token)); expect({ status: issued.status, error: lastTransactionError }).toEqual({ status: 200, error: null }); const body = await issued.json();
  expect((await assessment(req("/api/research/assessments", { action: "display", receiptId: body.receiptId }, token))).status).toBe(200);
  expect((await assessment(req("/api/research/assessments", { action: "submit", receiptId: body.receiptId, supportUsed: "none", responses: responses(stage) }, token))).status).toBe(200);
  return body.receiptId;
}
async function prepared() {
  const baselineToken = issueBaselineCredential(admissionId, 1, new Date("2026-01-02T12:00:00Z"));
  const baselineId = await finishAssessment("A", baselineToken);
  jest.setSystemTime(new Date("2026-01-02T09:00:00Z"));
  const frozen = await teaching(req("/api/teaching/study-allocation", { action: "freeze-protocol", manifest, externalApprovalRef: "synthetic-external-approved-protocol", confirmApprovedExternalProtocol: true }));
  expect(frozen.status).toBe(200); const { protocolHash } = await frozen.json();
  const input = { admissionId, protocolHash, condition: "dart", assignmentRecordRef: "synthetic-sequence-row-1", requestId: "synthetic-request-1", practiceOpensAt: "2026-01-02T10:00:00Z", practiceClosesAt: "2026-01-03T10:00:00Z", handoffExpiresAt: "2026-01-02T20:00:00Z" };
  const allocated = await teaching(req("/api/teaching/study-allocation", { action: "allocate", ...input })); expect(allocated.status).toBe(200);
  const body = await allocated.json(); return { ...body, input, baselineId };
}
async function claimed() { const p = await prepared(); const r = await handoff(req("/api/research/study-access/claim", { invitation: p.invitation })); expect(r.status).toBe(200); return { ...p, ...await r.json() }; }
async function practice(token: string, index: number) {
  jest.setSystemTime(new Date(Date.now() + 1000)); const person = tables.Participant[0];
  const request = req("/api/research/schedule", { vocabularyId: "server-selected" }, token);
  const issue = await issueStudyPractice(request, person, {}); expect(issue.status).toBe(200); const task = await issue.json();
  expect((await issueStudyPractice(request, person, { action: "display", decisionReceipt: task.decisionReceipt })).status).toBe(200);
  const answer = tables.ResearchDecisionReceipt.find(r => r.receiptId === task.receiptId)!.expectedAnswer;
  const body = { clientEventId: `synthetic-event-${index}`, answerText: answer, decisionReceipt: task.decisionReceipt, taskPrompt: task.task.prompt };
  const result = await submitStudyPractice(request, person, body); expect(result.status).toBe(200); return { task, body, request };
}

test("gates and explicit isolated DB block new operations before protocol writes", async () => {
  delete process.env.RESEARCH_LONGITUDINAL_ENABLED;
  expect((await handoff(req("/api/research/study-access/claim", { invitation: "x".repeat(43) }))).status).toBe(404);
  expect(tables.Allocation).toHaveLength(0);
  process.env.RESEARCH_LONGITUDINAL_ENABLED = "true"; delete process.env.RESEARCH_MONGO_URI;
  expect((await teaching(req("/api/teaching/study-allocation", { action: "freeze-protocol", manifest, externalApprovalRef: "synthetic-ref", confirmApprovedExternalProtocol: true }))).status).toBe(409);
  expect(tables.Protocol).toHaveLength(0);
});
test("actual A links into allocated Participant without fabricating CEFR, pretest total or consent fields", async () => {
  const p = await prepared(); expect(tables.Participant).toHaveLength(1);
  expect(tables.Participant[0].baselineReceiptId).toBe(p.baselineId);
  expect(tables.Receipt.find(r => r.receiptId === p.baselineId)!.condition).toBe("unallocated");
  for (const key of ["cefrLevel", "stratum", "pretestScore", "consentDocHash", "consentSignedAt"]) expect(tables.Participant[0]).not.toHaveProperty(key);
  const retry = await allocateStudy(p.input, teacher, m); expect(retry).toMatchObject({ idempotent: true, handoffAvailable: false });
  expect(tables.Participant).toHaveLength(1);
  await expect(allocateStudy({ ...p.input, condition: "hlr" }, teacher, m)).rejects.toThrow();
});
test("one-use handoff, epoch reissue and revoked protocol prevent stale practice", async () => {
  const p = await claimed();
  expect((await handoff(req("/api/research/study-access/claim", { invitation: p.invitation }))).status).toBe(409);
  jest.setSystemTime(new Date("2026-01-02T10:00:00Z"));
  await changeStudyAccess({ action: "reissue", allocationId: tables.Allocation[0].allocationId, revision: tables.Allocation[0].revision, handoffExpiresAt: "2026-01-02T20:00:00Z" }, teacher, m);
  expect((await issueStudyPractice(req("/api/research/schedule", {}, p.participantToken), tables.Participant[0], {})).status).toBe(409);
  tables.Protocol[0].status = "revoked";
  expect((await assessment(req("/api/research/assessments", { action: "issue", stage: "B" }, p.participantToken))).status).toBe(409);
});
test.each(["g7_9", "g11_12", "g15_16", "g18_19"] as const)("%s actual A→allocation→claim→practice→B→C→projected export preserves original A", async age => {
  useAge(age);
  manifest.practice.minimumCompletedPerItem = 2;
  const p = await claimed();
  expect((await issueStudyPractice(req("/api/research/schedule", {}, p.participantToken), tables.Participant[0], {})).status).toBe(409);
  jest.setSystemTime(new Date("2026-01-02T10:00:00Z"));
  expect((await assessment(req("/api/research/assessments", { action: "issue", stage: "B" }, p.participantToken))).status).toBe(409);
  for (let i = 0; i < 6; i++) await practice(p.participantToken, i);
  jest.setSystemTime(new Date(Date.now() + 2 * 3600000));
  for (let i = 6; i < 12; i++) await practice(p.participantToken, i);
  expect(tables.ReviewLog).toHaveLength(12); expect(new Set(tables.ReviewLog.map(r => r.vocabularyId)).size).toBe(6);
  expect(tables.ReviewLog.filter(r => r.dPrev === 0)).toHaveLength(6);
  expect(tables.ReviewLog.every(r => r.protocolHash === p.input.protocolHash && r.featureVector[1] === 0 && r.explorationEpsilon === 0)).toBe(true);
  jest.setSystemTime(new Date("2026-01-03T10:00:01Z"));
  await completeStudyPractice({ allocationId: tables.Allocation[0].allocationId, revision: tables.Allocation[0].revision }, teacher, m);
  const b = await finishAssessment("B", p.participantToken);
  expect(tables.Receipt.find(r => r.receiptId === b)!.baselineReceiptId).toBe(p.baselineId);
  expect((await assessment(req("/api/research/assessments", { action: "issue", stage: "B" }, p.participantToken))).status).toBe(409);
  expect((await assessment(req("/api/research/assessments", { action: "issue", stage: "C" }, p.participantToken))).status).toBe(409);
  jest.setSystemTime(new Date("2026-01-06T10:00:01Z")); await finishAssessment("C", p.participantToken);
  expect(tables.Participant[0].finishedAt).toEqual(new Date());
  expect(tables.Receipt.filter(r => r.studyAllocationId === tables.Allocation[0].allocationId && r.submittedAt).map(r => r.stage)).toEqual(["B", "C"]);
  const exported = buildStudyExport({ protocol: tables.Protocol[0], allocations: tables.Allocation, admissions: tables.Admission, assessments: tables.Receipt,
    plans: tables.Plan, decisions: tables.DecisionLog, reviews: tables.ReviewLog, receipts: tables.ResearchDecisionReceipt, practiceResponses: tables.PracticeResponse }, id => `synthetic-pseudo-${id.length}`, true);
  expect(exported.dataQuality.originalBaselineLinked).toBe(true); expect(exported.assessments.map(a => a.stage)).toEqual(["A", "B", "C"]);
  expect(exported.reviews).toHaveLength(12); expect(exported.safeguards.rawResponsesIncluded).toBe(false);
  expect(JSON.stringify(exported)).not.toContain("answerText"); expect(JSON.stringify(exported)).not.toContain("Synthetic manual response.");
});
test("practice submission retries are scoped and do not double count", async () => {
  const p = await claimed(); jest.setSystemTime(new Date("2026-01-02T10:00:00Z")); const r = await practice(p.participantToken, 1);
  const retry = await submitStudyPractice(r.request, tables.Participant[0], r.body); expect(retry.status).toBe(200); expect(await retry.json()).toMatchObject({ deduplicated: true });
  expect(tables.ReviewLog).toHaveLength(1);
});
test("incomplete coverage, future practice and withdrawal block progression", async () => {
  const p = await claimed(); jest.setSystemTime(new Date("2026-01-03T10:00:01Z"));
  await expect(completeStudyPractice({ allocationId: tables.Allocation[0].allocationId, revision: tables.Allocation[0].revision }, teacher, m)).rejects.toThrow(/practice/);
  await changeStudyAccess({ action: "withdraw", allocationId: tables.Allocation[0].allocationId, revision: tables.Allocation[0].revision }, code, m);
  expect((await assessment(req("/api/research/assessments", { action: "issue", stage: "B" }, p.participantToken))).status).toBe(403);
});

test("missing B stays missing without erasing delayed C outcome", async () => {
  const p = await claimed(); jest.setSystemTime(new Date("2026-01-02T10:00:00Z"));
  for (let i = 0; i < 6; i++) await practice(p.participantToken, i);
  jest.setSystemTime(new Date("2026-01-03T10:00:01Z"));
  await completeStudyPractice({ allocationId: tables.Allocation[0].allocationId, revision: tables.Allocation[0].revision }, teacher, m);
  jest.setSystemTime(new Date("2026-01-06T10:00:01Z")); await finishAssessment("C", p.participantToken);
  expect(tables.Receipt.filter(r => r.submittedAt).map(r => r.stage)).toEqual(["A", "C"]);
});
test("productive practice remains pending until human rating; late grade does not move completion clock", async () => {
  manifest.commonHow = { taskCycle: [2], humanRubricVersion: "synthetic-human-rubric", humanOutcomeCriterionRef: "synthetic-criterion" };
  const p = await claimed(); jest.setSystemTime(new Date("2026-01-02T10:00:00Z"));
  const sent = await practice(p.participantToken, 0);
  expect(tables.ReviewLog).toHaveLength(0); expect(tables.PracticeResponse[0].status).toBe("pending");
  const submittedAt = tables.PracticeResponse[0].submittedAt;
  expect((await issueStudyPractice(sent.request, tables.Participant[0], {})).status).toBe(409);
  jest.setSystemTime(new Date(new Date(submittedAt).getTime() + 2 * 3600000));
  await scoreStudyPractice({ allocationId: tables.Allocation[0].allocationId, responseId: tables.PracticeResponse[0].responseId,
    recall: 1, rubricVersion: "synthetic-human-rubric", evidenceRef: "synthetic-rating-record" }, teacher, m);
  expect(tables.ReviewLog).toHaveLength(1);
  expect(tables.ReviewLog[0].completedAt).toEqual(submittedAt); expect(tables.ReviewLog[0].gradedAt).toEqual(new Date());
  expect(new Date(tables.ResearchTimingState[0].nextReviewDate).getTime()).toBe(new Date(submittedAt).getTime() + 3600000);
  expect(tables.PracticeResponse[0]).toMatchObject({ vocabularyId: sent.task.vocabularyId, retrievalType: 2, status: "graded" });
});
test("credential-bearing success and failure responses are explicitly no-store", async () => {
  delete process.env.RESEARCH_LONGITUDINAL_ENABLED;
  const off = await handoff(req("/api/research/study-access/claim", { invitation: "x".repeat(43) }));
  expect(off.headers.get("cache-control")).toContain("no-store");
  process.env.RESEARCH_LONGITUDINAL_ENABLED = "true";
  const p = await prepared();
  const response = await handoff(req("/api/research/study-access/claim", { invitation: p.invitation }));
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toContain("no-store");
  (assessmentTeacher as jest.Mock).mockResolvedValue(null);
  const denied = await teaching(req("/api/teaching/study-allocation", { action: "allocate" }));
  expect(denied.status).toBe(403); expect(denied.headers.get("cache-control")).toContain("no-store");
});
test("actual schedule/display/review HTTP wrappers dispatch valid study requests and persist exactly one completion", async () => {
  const p = await claimed(); jest.setSystemTime(new Date("2026-01-02T10:00:00Z"));
  const issued = await scheduleRoute(req("/api/research/schedule", { vocabularyId: "server-selected" }, p.participantToken));
  expect(issued.status).toBe(200); const task = await issued.json();
  const display = await scheduleRoute(req("/api/research/schedule", { vocabularyId: "server-selected", action: "display", decisionReceipt: task.decisionReceipt }, p.participantToken));
  expect(display.status).toBe(200);
  const body = { clientEventId: "00000000-0000-4000-8000-000000000001", sessionId: "synthetic-session", vocabularyId: task.vocabularyId,
    decisionReceipt: task.decisionReceipt, taskPrompt: task.task.prompt, servedAt: new Date().toISOString(), elapsedMs: 1000, responseTimeMs: 1000, quality: 3,
    answerText: tables.ResearchDecisionReceipt.find(r => r.receiptId === task.receiptId)!.expectedAnswer };
  const submitted = await reviewRoute(req("/api/research/review", body, p.participantToken));
  expect(submitted.status).toBe(200); expect(await submitted.json()).toMatchObject({ status: "completed" });
  expect(tables.ReviewLog).toHaveLength(1);
  expect(tables.ReviewLog[0]).toMatchObject({ sessionId: "synthetic-session", quality: 3, elapsedMs: 1000, responseTimeMs: 1000 });
  expect((await reviewRoute(req("/api/research/review", body, p.participantToken))).status).toBe(200);
  expect(tables.ReviewLog).toHaveLength(1);
});
test("new scoped token cannot bypass frozen protocol through legacy decision/progress/withdraw/task generation routes", async () => {
  const p = await claimed();
  expect((await legacyDecide(req("/api/research/decide", {}, p.participantToken))).status).toBe(409);
  expect((await legacyProgress(new NextRequest("http://localhost/api/research/progress", { headers: { authorization: `Bearer ${p.participantToken}` } }))).status).toBe(409);
  expect((await legacyWithdraw(req("/api/research/withdraw", {}, p.participantToken))).status).toBe(409);
  expect((await legacyGenerate(req("/api/retrieval-task/generate", {}, p.participantToken))).status).toBe(409);
  expect(generateRetrievalTask).not.toHaveBeenCalled(); expect(tables.DecisionLog).toHaveLength(0);
  expect(tables.Participant[0]).not.toHaveProperty("dropoutAt");
});
