/** OPT-IN real local Mongo integration. Never loads .env or remote DB config.
 * 1. Run artifacts/dart-backup/local-mongo-bootstrap.cjs (owned loopback replset).
 * 2. Set DART_REAL_LOCAL_TEST=1 and SYNTHETIC_MONGO_RUN_CONFIG to its ready.json.
 * 3. Run this file alone with Jest --runInBand. No mongoose/model/auth mocks.
 * All dates, timers and sockets are real; synthetic protocols use short windows.
 */
import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { randomBytes, randomUUID } from "crypto";
const enabled = process.env.DART_REAL_LOCAL_TEST === "1";
const run = enabled ? describe : describe.skip;
jest.setTimeout(180000);
run("REAL loopback replica-set synthetic study chain", () => {
  let m: any, conn: any, api: any, lib: any, cookie: string, adminCookie: string, config: any;
  let syntheticIp = "127.0.0.2";
  const RealDate = Date; let clock = RealDate.now();
  const groups = ["g7_9", "g11_12", "g15_16", "g18_19"] as const;
  const subjects: any[] = []; const evidence: any = { mode: "REAL_LOCAL_MONGO_SYNTHETIC_ONLY", subjects: [], checks: [] };
  const tick = () => {};
  const iso = (offset = 0) => new Date(RealDate.now() + offset).toISOString();
  async function waitUntil(time: number) { const ms = time - RealDate.now(); if (ms > 30000) throw new Error("Unexpected long synthetic wait"); if (ms > 0) await new Promise(resolve => setTimeout(resolve, ms)); }
  beforeAll(async () => {
    const privateRoot = resolve(process.cwd(), "../dart-backup");
    const file = resolve(process.env.SYNTHETIC_MONGO_RUN_CONFIG ?? "");
    if (!file.startsWith(privateRoot + require("path").sep) || !/mongo-run-[a-z0-9_]+[\\/]ready\.json$/.test(file)) throw new Error("Refusing unowned run config");
    config = JSON.parse(readFileSync(file, "utf8"));
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/dart_synthetic_[a-z0-9_]+\?replicaSet=dartSynthetic$/.test(config.uri) || !/^dart_synthetic_[a-z0-9_]+$/.test(config.dbName) || resolve(config.runPath) !== dirname(file) || config.bindIp !== "127.0.0.1") throw new Error("Refusing nonlocal database");
    if (new URL(config.uri).pathname !== "/" + config.dbName) throw new Error("URI/database mismatch");
    // Every invocation gets a fresh owned namespace, preserving failed-run
    // evidence without dropping or overwriting any earlier test database.
    const oldName = config.dbName; config.dbName += "_" + randomBytes(3).toString("hex"); config.uri = config.uri.replace("/" + oldName + "?", "/" + config.dbName + "?");
    console.log(JSON.stringify({ phase: "ISOLATION_CONFIRMED", host: "127.0.0.1", dbName: config.dbName, runPath: config.runPath }));
    // Clear inherited app/provider configuration without inspecting values.
    for (const key of Object.keys(process.env)) if (/MONGO|RESEARCH|ADMISSION|NEXTAUTH|AUTH_SECRET|AI_KEY|API_KEY|DART_WEIGHTS|VERCEL|ASSESSMENT|PAID_AI/.test(key)) delete process.env[key];
    Object.assign(process.env, { RESEARCH_MONGO_URI: config.uri, RESEARCH_MONGO_DB: config.dbName,
      MONGO_URI: config.uri.replace(config.dbName, config.dbName + "_forbidden_app"), MONGO_DB: config.dbName + "_forbidden_app",
      DART_RESEARCH_ENABLED: "true", RESEARCH_LONGITUDINAL_ENABLED: "true", RESEARCH_ADMISSION_ENABLED: "true", ASSESSMENT_ALLOW_TEXT_RESPONSES: "true", PAID_AI_DISABLED: "true",
      RESEARCH_SALT: randomBytes(48).toString("hex"), ADMISSION_TOKEN_SECRET: randomBytes(48).toString("hex"), NEXTAUTH_SECRET: randomBytes(48).toString("hex"), NEXTAUTH_URL: "http://localhost" });
    const allocation = await import("@/lib/studyAllocation");
    const material = await import("@/lib/materialApprovalStore");
    m = await allocation.studyDependencies(); m.Material = await material.materialReviewModel(); conn = m.Allocation.db;
    conn.getClient().monitorCommands = true;
    conn.getClient().on("commandFailed", (event: any) => { evidence.commandFailures ??= []; evidence.commandFailures.push({ command: event.commandName, name: event.failure?.name, code: event.failure?.code, message: event.failure?.message }); });
    const hello = await conn.db.admin().command({ hello: 1 });
    expect(hello.isWritablePrimary).toBe(true); expect(hello.setName).toBe("dartSynthetic");
    expect(conn.name).toBe(config.dbName); expect(conn.host).toBe("127.0.0.1");
    // Index creation finishes before any race/transaction tests.
    for (const Model of new Set<any>(Object.values(m))) if (typeof Model?.init === "function") await Model.init();
    evidence.topology = { db: conn.name, host: conn.host, port: conn.port, replicaSet: hello.setName, primary: hello.isWritablePrimary, version: (await conn.db.admin().command({ buildInfo: 1 })).version };
    evidence.indexes = {};
    for (const name of ["Allocation", "Admission", "Receipt", "ReviewLog", "ResearchDecisionReceipt", "PracticeResponse"]) evidence.indexes[name] = (await m[name].collection.indexes()).map((i: any) => ({ name: i.name, unique: i.unique === true, key: i.key }));
    const jwt = await import("next-auth/jwt"); cookie = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET!, token: { sub: "synthetic-local-teacher", role: "teacher" }, maxAge: 365 * 86400 });
    adminCookie = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET!, token: { sub: "synthetic-local-admin", role: "admin" }, maxAge: 3600 });
    api = {
      materials: (await import("@/app/api/material-review/route")).POST,
      forms: (await import("@/app/api/assessment-review/route")).POST,
      invite: (await import("@/app/api/teaching/admissions/route")).POST,
      claimBaseline: (await import("@/app/api/research/admission/claim/route")).POST,
      assessment: (await import("@/app/api/research/assessments/route")).POST,
      teaching: (await import("@/app/api/teaching/study-allocation/route")).POST,
      handoff: (await import("@/app/api/research/study-access/claim/route")).POST,
      schedule: (await import("@/app/api/research/schedule/route")).POST,
      review: (await import("@/app/api/research/review/route")).POST,
      withdraw: (await import("@/app/api/research/study-access/withdraw/route")).POST,
      export: (await import("@/app/api/teaching/study-export/route")).POST,
    };
    lib = { ...await import("@/lib/admission"), ...await import("@/lib/assessmentPolicy"), ...await import("@/lib/ageVocabularyBank"), ...await import("@/lib/ageAssessments"), ...await import("@/lib/agePracticeDrafts"), ...await import("@/lib/materialApproval"),
      ...await import("@/lib/studyProtocol"), ...await import("@/lib/studyExport"), ...allocation };
  });
  afterAll(async () => {
    try { if (conn) { evidence.collectionCounts = {}; for (const c of await conn.db.listCollections().toArray()) evidence.collectionCounts[c.name] = await conn.db.collection(c.name).countDocuments();
      writeFileSync(join(config.runPath, `integration-evidence-${config.dbName}.json`), JSON.stringify(evidence, null, 2)); await conn.close(); }
    } finally { global.Date = RealDate; }
  });
  function request(path: string, body: any, token?: string, teacher: boolean | "admin" = false) {
    const { NextRequest } = require("next/server");
    return new NextRequest("http://localhost" + path, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost", "x-real-ip": syntheticIp,
      ...(token ? { authorization: `Bearer ${token}` } : {}), ...(teacher ? { cookie: `next-auth.session-token=${teacher === "admin" ? adminCookie : cookie}` } : {}) }, body: JSON.stringify(body) });
  }
  async function post(name: string, body: any, token?: string, teacher = false) {
    const response = await api[name](request("/api/" + name, body, token, teacher));
    const data = await response.json();
    if (response.status !== 200) throw new Error(`${name}/${body.action ?? body.stage ?? ""}: HTTP ${response.status}: ${JSON.stringify(data)}`);
    return data;
  }
  function answers(age: string, stage: string) { return lib.getAgeAssessment(age, stage).items.map((i: any) => ({ itemId: i.itemId, response: i.answerKey ?? i.acceptedResponses?.[0] ?? "Synthetic local human-rating response." })); }
  async function finishForm(age: string, stage: string, token: string) {
    tick(); const issued = await post("assessment", { action: "issue", stage }, token);
    await post("assessment", { action: "display", receiptId: issued.receiptId }, token);
    await post("assessment", { action: "submit", receiptId: issued.receiptId, supportUsed: "none", responses: answers(age, stage) }, token);
    return issued.receiptId;
  }
  async function setup(age: string, ordinal: number, productive = false) {
    // Distinct synthetic clients exercise the real limiter without exhausting
    // a single address across all five independent synthetic subjects.
    syntheticIp = `127.0.0.${ordinal + 2}`;
    // Real wallclock throughout; no Mongo driver/session time manipulation.
    const words = lib.getAgeVocabulary(age);
    if (ordinal < 4) {
      for (const word of words) await post("materials", { itemId: word.id, ageGroup: age, status: "approved", revision: 0, contentHash: lib.materialHash(word), tasks: lib.draftPracticeTasks(word), allowedTypes: [0, 1, 2, 3], note: "SYNTHETIC LOCAL TEST ONLY" }, undefined, true);
      for (const stage of ["A", "B", "C"]) { const form = lib.getAgeAssessment(age, stage); await post("forms", { action: "form", ageGroup: age, stage, status: "approved", revision: 0, formHash: lib.hashAssessmentForm(form), confirmWholeForm: true, note: "SYNTHETIC LOCAL TEST ONLY" }, undefined, true); }
    }
    const refs: any = { protocolVersion: "synthetic-local-v1", ageRecordRef: "synthetic-age-record", ageCheckedAt: iso(-60000), sitePermissionRef: "synthetic-site-record", ethicsDispositionRef: "synthetic-ethics-record", consentVersion: "synthetic-consent-v1", consentAt: iso(-60000), ...(age === "g18_19" ? { adultConsentRef: "synthetic-adult-record" } : { guardianConsentRef: "synthetic-guardian-record", childAssentRef: "synthetic-assent-record" }) };
    const invited = await post("invite", { action: "invite", ageGroup: age, evidence: refs, confirmExternalRecords: true, inviteExpiresAt: iso(86400000), credentialHours: 4 }, undefined, true);
    const plan = { action: "plan", participantCode: invited.participantCode, ageGroup: age, revision: 0, baselineClosesAt: iso(3600000), immediateWindowHours: 10/3600, delayedAfterHours: 12/3600, delayedWindowHours: 15/3600, confirmCurriculum: true,
      curriculumLinks: words.map((w: any) => ({ targetId: w.targetId, materialItemId: w.id, materialSenseId: w.senseId, materialRevision: 1, confirmedSense: w.viDefinition })), note: "Synthetic local timetable, no participant or approval claim" };
    await post("forms", plan, undefined, true);
    const storedAdmission = await m.Admission.findOne({ participantCode: invited.participantCode }).lean();
    const storedPlan = await m.Plan.findOne({ participantCode: invited.participantCode }).lean();
    lib.validateAdmissionEvidence(age, storedAdmission.evidence, new Date()); lib.validateAssessmentPlan(storedPlan);
    lib.issueBaselineCredential(storedAdmission.admissionId, storedAdmission.credentialEpoch, new Date(Math.min(RealDate.now() + storedAdmission.credentialHours * 3600000, new Date(storedPlan.baselineClosesAt).getTime())), new Date());
    const baseline = await post("claimBaseline", { invitation: invited.invitation });
    const baselineId = await finishForm(age, "A", baseline.baselineToken);
    const manifest = { protocolId: "synthetic-local-" + age, version: "synthetic-v1", ageGroup: age, design: "matched-when-hlr-dart", allocation: { method: "external-sequence-attested", sequenceRef: "synthetic-local-sequence" }, commonWhat: "least-completed-due", commonHow: { taskCycle: productive ? [2] : [0, 1], ...(productive ? { humanRubricVersion: "synthetic-human-v1", humanOutcomeCriterionRef: "synthetic-binary-criterion" } : {}) },
      features: { policy: "omit-unmeasured-zero", names: lib.STUDY_FEATURE_NAMES }, weights: { theta: [1, 0, 0, .2, .1, 0], alpha: .5, provenanceRef: "synthetic-not-trained", status: "candidate-unvalidated" }, timing: { targetRecall: .8, minIntervalHours: .000001, maxIntervalHours: .01, firstIntervalHours: .000001 }, practice: { minimumCompletedPerItem: 2 }, assessment: { immediateWindowHours: 10/3600, delayedAfterHours: 12/3600, delayedWindowHours: 15/3600, delayedAnchor: "practice-completed" },
      materials: words.map((w: any) => ({ itemId: w.id, senseId: w.senseId, revision: 1, contentHash: lib.materialHash(w) })), forms: Object.fromEntries(["A", "B", "C"].map(stage => [stage, lib.hashAssessmentForm(lib.getAgeAssessment(age, stage))])) };
    const frozen = await post("teaching", { action: "freeze-protocol", manifest, externalApprovalRef: "synthetic-external-protocol-ref", confirmApprovedExternalProtocol: true }, undefined, true);
    const input = { action: "allocate", admissionId: (await m.Admission.findOne({ participantCode: invited.participantCode }).lean()).admissionId, protocolHash: frozen.protocolHash, condition: ordinal % 2 ? "hlr" : "dart", assignmentRecordRef: "synthetic-sequence-row-" + ordinal, requestId: randomUUID(), practiceOpensAt: iso(100), practiceClosesAt: iso(15000), handoffExpiresAt: iso(14000) };
    const allocatedResponses = await Promise.all([api.teaching(request("/api/teaching", input, undefined, true)), api.teaching(request("/api/teaching", input, undefined, true))]);
    const allocatedData = await Promise.all(allocatedResponses.map((r: Response) => r.json()));
    expect(allocatedResponses.every((r: Response) => [200, 409].includes(r.status))).toBe(true);
    const allocated = allocatedData.find((r: any, i: number) => allocatedResponses[i].status === 200 && r.invitation);
    expect(allocated?.invitation).toBeTruthy();
    expect(await m.Allocation.countDocuments({ participantCode: invited.participantCode })).toBe(1);
    expect(await m.Participant.countDocuments({ participantCode: invited.participantCode })).toBe(1);
    const retry = await post("teaching", input, undefined, true); expect(retry.idempotent).toBe(true); expect(retry.invitation).toBeUndefined();
    evidence.checks.push(age + ":concurrent-allocation-single-row-idempotent-retry");
    const s = { age, code: invited.participantCode, baselineId, input, allocated, manifest, words } as any;
    subjects.push(s); return s;
  }
  async function practice(s: any, serial: number) {
    await waitUntil(RealDate.now() + 3); const task = await post("schedule", { vocabularyId: "server-selected" }, s.token);
    await post("schedule", { vocabularyId: "server-selected", action: "display", decisionReceipt: task.decisionReceipt }, s.token);
    const receipt = await m.ResearchDecisionReceipt.findOne({ receiptId: task.receiptId }).select("+expectedAnswer").lean();
    const body = { clientEventId: randomUUID(), sessionId: "synthetic-local-session-" + serial, vocabularyId: task.vocabularyId, decisionReceipt: task.decisionReceipt, taskPrompt: task.task.prompt, servedAt: iso(), elapsedMs: 1000, responseTimeMs: 1000, quality: 3, answerText: receipt.expectedAnswer };
    let result: any;
    if (serial === 0) {
      const duplicate = await Promise.all([api.review(request("/api/review", body, s.token)), api.review(request("/api/review", body, s.token))]);
      expect(duplicate.some((r: Response) => r.status === 200)).toBe(true);
      expect(duplicate.every((r: Response) => [200, 409].includes(r.status))).toBe(true);
      result = await duplicate.find((r: Response) => r.status === 200)!.json();
      expect(await m.PracticeResponse.countDocuments({ clientEventId: body.clientEventId })).toBe(1);
      expect(await m.ReviewLog.countDocuments({ clientEventId: body.clientEventId })).toBe(1);
      expect((await post("review", body, s.token)).deduplicated).toBe(true);
      evidence.checks.push(s.age + ":actual-review-concurrent-first-submit-one-log-idempotent-retry");
    } else result = await post("review", body, s.token);
    return { task, body, result };
  }
  test("real unique indexes and transaction rollback enforce database invariants", async () => {
    const session = await conn.startSession(); const code = "synthetic-rollback-" + randomUUID();
    try { await expect(session.withTransaction(async () => { await m.Admission.create([{ admissionId: code, participantCode: code, studyId: "synthetic", ageGroup: "g18_19", evidence: {}, status: "invited", credentialEpoch: 1, revision: 1 }], { session }); throw new Error("synthetic-intentional-rollback"); })).rejects.toThrow("synthetic-intentional-rollback"); } finally { await session.endSession(); }
    expect(await m.Admission.countDocuments({ participantCode: code })).toBe(0);
    evidence.checks.push("real-transaction-rollback-no-document");
  });
  test.each(groups)("%s real teacher review→invite→baseline A→allocation→12 practice→B/C→export", async age => {
    const s = await setup(age, groups.indexOf(age));
    const claims = await Promise.all([api.handoff(request("/api/handoff", { invitation: s.allocated.invitation })), api.handoff(request("/api/handoff", { invitation: s.allocated.invitation }))]);
    expect(claims.map((r: Response) => r.status).sort()).toEqual([200, 409]);
    const claimed = await claims.find((r: Response) => r.status === 200)!.json(); s.token = claimed.participantToken;
    evidence.checks.push(age + ":actual-one-use-handoff-concurrent-claim");
    expect((await api.handoff(request("/api/handoff", { invitation: s.allocated.invitation }))).status).toBe(409);
    await waitUntil(new Date(s.input.practiceOpensAt).getTime() + 20);
    for (let i = 0; i < 6; i++) await practice(s, i);
    await waitUntil(RealDate.now() + 10);
    for (let i = 6; i < 12; i++) await practice(s, i);
    const reviews = await m.ReviewLog.find({ userId: s.code }).lean(); expect(reviews).toHaveLength(12);
    expect(reviews.filter((r: any) => r.dPrev === 0)).toHaveLength(6);
    const participant = await m.Participant.findOne({ participantCode: s.code }).lean(); expect(participant.cefrLevel).toBeUndefined(); expect(participant.pretestScore).toBeUndefined();
    await waitUntil(new Date(s.input.practiceClosesAt).getTime() + 20);
    const a = await m.Allocation.findOne({ participantCode: s.code }).lean(); await post("teaching", { action: "complete-practice", allocationId: a.allocationId, revision: a.revision }, undefined, true);
    await finishForm(age, "B", s.token);
    expect((await api.assessment(request("/api/assessment", { action: "issue", stage: "C" }, s.token))).status).toBe(409);
    const completed = await m.Allocation.findOne({ participantCode: s.code }).lean();
    await waitUntil(new Date(completed.practiceCompletedAt).getTime() + 12020); await finishForm(age, "C", s.token);
    const assessments = await m.Receipt.find({ participantCode: s.code }).lean();
    const exported = lib.buildStudyExport({ protocol: await m.Protocol.findOne({ protocolHash: s.input.protocolHash }).lean(), allocations: await m.Allocation.find({ participantCode: s.code }).lean(), admissions: await m.Admission.find({ participantCode: s.code }).lean(), assessments, plans: await m.Plan.find({ participantCode: s.code }).lean(), reviews, decisions: await m.DecisionLog.find({ participantCode: s.code }).lean(), receipts: await m.ResearchDecisionReceipt.find({ participantCode: s.code }).lean(), practiceResponses: await m.PracticeResponse.find({ participantCode: s.code }).lean() }, (id: string) => require("crypto").createHash("sha256").update("synthetic-test-salt|" + id).digest("hex"), true);
    expect(exported.dataQuality.originalBaselineLinked).toBe(true); expect(exported.assessments.map((r: any) => r.stage)).toEqual(["A", "B", "C"]); expect(exported.reviews).toHaveLength(12);
    expect(JSON.stringify(exported)).not.toContain("answerText"); expect(exported.safeguards.rawResponsesIncluded).toBe(false);
    const exportRequest = request("/api/teaching/study-export", { protocolHash: s.input.protocolHash }, undefined, "admin");
    const actualExport = await api.export(exportRequest); expect(actualExport.status).toBe(200); expect(actualExport.headers.get("cache-control")).toBe("no-store");
    const actualPayload = await actualExport.json(); expect(actualPayload.dataQuality.originalBaselineLinked).toBe(true); expect(actualPayload.reviews).toHaveLength(12);
    expect(actualPayload.assessments.map((r: any) => r.stage)).toEqual(["A", "B", "C"]);
    expect(JSON.stringify(actualPayload)).not.toMatch(/answerText|answerKey|acceptedResponses|invitationDigest|participantToken/);
    evidence.checks.push(age + ":actual-admin-export-route-snapshot-no-answers");
    evidence.subjects.push({ ageGroup: age, stages: assessments.filter((r: any) => r.submittedAt).map((r: any) => r.stage), reviewCount: reviews.length, originalBaselineLinked: true, productiveResultsPending: true });
    writeFileSync(join(config.runPath, `projected-${config.dbName}-${age}.json`), JSON.stringify(exported, null, 2));
  });
  test("real unique practice client-event index rejects concurrent duplicate inserts", async () => {
    const id = "synthetic-unique-" + randomUUID();
    const item = { responseId: id, clientEventId: id, receiptId: id, allocationId: id, participantCode: id, status: "graded" };
    const both = await Promise.allSettled([m.PracticeResponse.create(item), m.PracticeResponse.create(item)]);
    expect(both.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(await m.PracticeResponse.countDocuments({ clientEventId: id })).toBe(1);
    evidence.checks.push("real-unique-practice-client-event-index");
  });
  test("real concurrent human grade and withdrawal serialize without a post-withdraw grade", async () => {
    const s = await setup("g18_19", 4, true);
    s.token = (await post("handoff", { invitation: s.allocated.invitation })).participantToken;
    await waitUntil(new Date(s.input.practiceOpensAt).getTime() + 20);
    const submitted = await practice(s, 1); expect(submitted.result.status).toBe("manual_pending");
    expect(await m.ReviewLog.countDocuments({ userId: s.code })).toBe(0);
    const pending = await m.PracticeResponse.findOne({ participantCode: s.code, status: "pending" }).lean();
    const grade = { action: "score-practice", allocationId: pending.allocationId, responseId: pending.responseId, recall: 1, rubricVersion: "synthetic-human-v1", evidenceRef: "synthetic-local-human-rating" };
    const raced = await Promise.all([api.teaching(request("/api/teaching", grade, undefined, true)), api.withdraw(request("/api/withdraw", {}, s.token))]);
    expect([200, 409]).toContain(raced[0].status); expect([200, 403]).toContain(raced[1].status);
    // If the grade won its transaction, withdrawal may lose its stale-revision
    // attempt; explicitly retry the authenticated withdrawal to close the subject.
    if (raced[1].status !== 200) await post("withdraw", {}, s.token);
    const person = await m.Participant.findOne({ participantCode: s.code }).lean();
    const row = await m.PracticeResponse.findOne({ responseId: pending.responseId }).lean();
    expect(person.dropoutAt).toBeTruthy();
    expect(await m.ReviewLog.countDocuments({ userId: s.code })).toBe(raced[0].status === 200 ? 1 : 0);
    if (row.gradedAt) expect(new Date(row.gradedAt).getTime()).toBeLessThanOrEqual(new Date(person.dropoutAt).getTime());
    expect((await api.teaching(request("/api/teaching", grade, undefined, true))).status).toBe(409);
    expect((await api.review(request("/api/review", submitted.body, s.token))).status).not.toBe(200);
    evidence.checks.push("actual-human-grade-vs-withdrawal-transaction-serialization-and-replay-denial");
  });
});
