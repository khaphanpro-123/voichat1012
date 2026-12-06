/* One-shot synthetic Preview QA. No real learner data, paid AI, or research routes. */
const { randomBytes } = require("node:crypto");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const { validateScope, verifyPreviewHost, cleanup } = require("./cleanup-preview-synthetic.cjs");

function validatePreviewUrl(env) {
  let url;
  try { url = new URL(env.QA_PREVIEW_URL); } catch { throw new Error("QA_PREVIEW_URL is required"); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.pathname !== "/" || url.search || url.hash ||
      host !== env.EXPECTED_PREVIEW_HOST || !host.endsWith(".vercel.app") ||
      host === "voichat1012.vercel.app") {
    throw new Error("QA_PREVIEW_URL must match the exact non-production Preview hostname");
  }
  return url.origin;
}

function validatePreviewShareUrl(env, base) {
  if (!env.QA_PREVIEW_SHARE_URL) return null;
  const raw = env.QA_PREVIEW_SHARE_URL;
  let url;
  try { url = new URL(raw); } catch { throw new Error("Invalid QA_PREVIEW_SHARE_URL"); }
  const authority = /^https:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (url.protocol !== "https:" || !authority || authority.toLowerCase() !== env.EXPECTED_PREVIEW_HOST ||
      url.origin !== base || url.username || url.password || url.port || url.pathname !== "/" || url.hash ||
      !url.search.startsWith("?_vercel_share=") || url.searchParams.size !== 1 ||
      url.searchParams.getAll("_vercel_share").length !== 1 || !url.searchParams.get("_vercel_share")) {
    throw new Error("QA_PREVIEW_SHARE_URL must be the exact Preview host with only _vercel_share");
  }
  return `${url.pathname}${url.search}`;
}

function makeSession(base, fetchImpl, initialCookies = new Map()) {
  const cookies = new Map(initialCookies);
  async function request(path, init = {}) {
    const headers = new Headers(init.headers || {});
    if (cookies.size) headers.set("Cookie", [...cookies].map(([key, value]) => `${key}=${value}`).join("; "));
    const response = await fetchImpl(`${base}${path}`, { ...init, headers, redirect: "manual", signal: AbortSignal.timeout(10000) });
    for (const value of response.headers.getSetCookie()) {
      const cookie = value.split(";", 1)[0];
      const equal = cookie.indexOf("=");
      if (equal > 0) cookies.set(cookie.slice(0, equal), cookie.slice(equal + 1));
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location && new URL(location, base).origin !== base) throw new Error("Cross-origin redirect blocked");
    }
    return response;
  }
  async function json(path, init = {}) {
    const response = await request(path, init);
    let body = null;
    try { body = await response.json(); } catch { /* A non-JSON response is a failed QA step. */ }
    return { status: response.status, body };
  }
  return { request, json, snapshotCookies: () => new Map(cookies), clear: () => cookies.clear() };
}

async function bootstrapProtection(base, sharePath, fetchImpl) {
  if (!sharePath) return new Map();
  const bootstrap = makeSession(base, fetchImpl);
  try {
    // One GET only. Redirects are inspected for same origin but never followed.
    const response = await bootstrap.request(sharePath);
    if (response.status !== 200 && ![301, 302, 303, 307, 308].includes(response.status)) {
      throw new Error("Preview protection bootstrap failed");
    }
    const cookies = bootstrap.snapshotCookies();
    if (!cookies.size) throw new Error("Preview protection cookie missing");
    return cookies;
  } finally {
    bootstrap.clear();
  }
}

function assertResult(result, status, predicate = () => true) {
  if (result.status !== status || !predicate(result.body)) throw new Error("Unexpected Preview response");
}

function validateTeachingQaRules(raw) {
  if (!raw) return null; // Existing vocabulary-review QA remains available.
  let config;
  try { config = JSON.parse(raw); } catch { throw new Error("Invalid synthetic teaching QA rules"); }
  if (!config || !Array.isArray(config.items) || config.items.length !== 2 ||
      typeof config.timingRuleVersion !== "string" || !config.timingRuleVersion.startsWith("synthetic-qa-") ||
      !["sm2", "hlr", "dart"].includes(config.algorithm) ||
      typeof config.selectionRuleVersion !== "string" || !config.selectionRuleVersion.startsWith("synthetic-qa-") ||
      typeof config.presentationRuleVersion !== "string" || !config.presentationRuleVersion.startsWith("synthetic-qa-") ||
      config.items.some((item, index) => !/^[a-fA-F0-9]{24}$/.test(item?.wordId || "") ||
        item.senseId !== `synthetic-qa-${index === 0 ? "a" : "b"}` ||
        typeof item.senseText !== "string" || !item.senseText.trim() ||
        typeof item.contextId !== "string" || !item.contextId.startsWith("synthetic-qa-") ||
        typeof item.contextText !== "string" || !item.contextText.trim() ||
        typeof item.promptVersion !== "string" || !item.promptVersion.startsWith("synthetic-qa-") ||
        ![0, 1, 2, 3].includes(item.taskFormat) || !["text", "text_audio"].includes(item.medium)) ||
      config.items[0].taskFormat !== 0 || config.items[0].medium !== "text" ||
      config.items[1].taskFormat !== 1 || config.items[1].medium !== "text_audio" ||
      config.items[0].wordId.toLowerCase() === config.items[1].wordId.toLowerCase()) {
    throw new Error("Teaching QA requires exactly two isolated synthetic rules");
  }
  return config;
}

function resolveTeachingQaRules(env) {
  if (env.QA_REQUIRE_TEACHING !== "true") throw new Error("QA_REQUIRE_TEACHING must be true");
  const rules = validateTeachingQaRules(env.QA_TEACHING_RULES_JSON);
  if (!rules) throw new Error("Required synthetic teaching QA rules are missing");
  return rules;
}

function qaOutcomeIsComplete(summary, requireTeaching) {
  return summary.qa === "passed" && summary.cleanup === "database_cleared" &&
    summary.oldCookieCoreAccess === "denied" &&
    (!requireTeaching || (summary.teaching === "passed" && summary.oldCookieTeachingAccess === "denied")) &&
    (summary.teaching === "not_run" || summary.oldCookieTeachingAccess === "denied");
}

async function exerciseTeachingReview(session, otherSession, wordId, rule, config) {
  const path = `/api/teaching-review?algorithm=${config.algorithm}`;
  const issued = await session.json(path);
  assertResult(issued, 200, (body) => body?.mode === "preview-three-decisions-test-only" &&
    body.words?.length === 1 && body.words[0].id === wordId &&
    /^[a-fA-F0-9]{24}$/.test(body.words[0].receiptId || "") &&
    body.words[0].task?.type === rule.taskFormat && body.words[0].medium === rule.medium &&
    body.words[0].selectedContent?.senseId === rule.senseId &&
    body.words[0].ruleVersions?.timing === config.timingRuleVersion &&
    body.words[0].ruleVersions?.selection === config.selectionRuleVersion &&
    body.words[0].ruleVersions?.presentation === config.presentationRuleVersion);
  const receiptId = issued.body.words[0].receiptId;
  const answer = (actor, targetId = wordId, targetReceipt = receiptId) => actor.json("/api/teaching-review", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vocabularyId: targetId, receiptId: targetReceipt, algorithm: config.algorithm, quality: 3,
      audioPlayed: false }),
  });
  // A different signed-in owner must not consume this receipt or review this word.
  assertResult(await answer(otherSession), 409);
  assertResult(await answer(session), 200, (body) => body?.success && body.retrievalType === rule.taskFormat);
  assertResult(await answer(session), 409); // Receipt replay must not increment review count.
  return receiptId;
}

async function exerciseTeachingPair(sessions, teachingRules, db, ids, setStage) {
  for (let index = 0; index < 2; index++) {
    setStage(`teaching_receipt_answer_replay_${index}`);
    const rule = teachingRules.items[index];
    const receiptId = await exerciseTeachingReview(sessions[index], sessions[1 - index],
      rule.wordId, rule, teachingRules);
    const persisted = await db.collection("teaching_exposures").findOne({
      _id: new ObjectId(receiptId), userId: ids[index],
    });
    if (persisted?.status !== "answered" || persisted.response?.quality !== 3 ||
        persisted.response?.audioPlayedReportedByClient !== false ||
        !(persisted.issuedAt instanceof Date) || !(persisted.answeredAt instanceof Date) ||
        persisted.taskFormat !== rule.taskFormat || persisted.selectedMedium !== rule.medium ||
        persisted.selectedContent?.senseId !== rule.senseId ||
        persisted.algorithm !== teachingRules.algorithm ||
        persisted.ruleVersions?.timing !== teachingRules.timingRuleVersion ||
        persisted.ruleVersions?.selection !== teachingRules.selectionRuleVersion ||
        persisted.ruleVersions?.presentation !== teachingRules.presentationRuleVersion ||
        await db.collection("teaching_exposures").countDocuments({ userId: ids[index] }) !== 1 ||
        await db.collection("vocabulary").countDocuments({ _id: new ObjectId(rule.wordId),
          userId: ids[index], timesReviewed: 1 }) !== 1) {
      throw new Error("Teaching receipt persistence mismatch");
    }
  }
}

async function login(session, base, email, password, expectedId) {
  const csrf = await session.json("/api/auth/csrf");
  assertResult(csrf, 200, (body) => typeof body?.csrfToken === "string");
  const form = new URLSearchParams({ csrfToken: csrf.body.csrfToken, email, password,
    callbackUrl: `${base}/dashboard-new`, json: "true" });
  const callback = await session.json("/api/auth/callback/credentials", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form,
  });
  if (callback.status !== 200 && callback.status !== 302 && callback.status !== 303) {
    throw new Error("Preview login failed");
  }
  const current = await session.json("/api/auth/session");
  assertResult(current, 200, (body) => body?.user?.id === expectedId);
}

async function scenario({ base, sharePath, db, identities, passwords, setStage, fetchImpl, teachingRules = null }) {
  setStage("protection_bootstrap");
  const protectionCookies = await bootstrapProtection(base, sharePath, fetchImpl);
  const sessions = identities.map(() => makeSession(base, fetchImpl, protectionCookies));
  protectionCookies.clear();
  const ids = [];
  try {
    for (let i = 0; i < identities.length; i++) {
      // Provision only in the pinned Preview database. HTTP registration could
      // accidentally create an account in another database if deployment env
      // is misconfigured, leaving it outside this runner's cleanup scope.
      setStage(`provision_synthetic_${i}`);
      const password = await bcrypt.hash(passwords[i], 10);
      const result = await db.collection("users").insertOne({ ...identities[i],
        fullName: "SYNTHETIC QA", password, role: "user", emailVerified: false,
        createdAt: new Date(), updatedAt: new Date() });
      ids.push(String(result.insertedId));
    }
    setStage("seed_synthetic_words");
    const words = ids.map((userId, i) => ({ userId, word: `qa_${identities[i].username}`,
      type: "noun", meaning: "synthetic test only", example: "Synthetic example.",
      exampleTranslation: "Ví dụ mô phỏng.", source: "synthetic_qa", level: "beginner",
      easeFactor: 2.5, interval: 1, repetitions: 0, timesReviewed: 0,
      timesCorrect: 0, timesIncorrect: 0, isLearned: false,
      nextReviewDate: new Date(0), createdAt: new Date(), updatedAt: new Date() }));
    const inserted = await db.collection("vocabularies").insertMany(words);
    const wordIds = Object.values(inserted.insertedIds).map(String);
    if (wordIds.length !== 2) throw new Error("Synthetic seed incomplete");
    if (teachingRules) {
      setStage("seed_synthetic_teaching_words");
      const rawIds = teachingRules.items.map((item) => new ObjectId(item.wordId));
      if (await db.collection("vocabulary").countDocuments({ _id: { $in: rawIds } }) ||
          await db.collection("teaching_exposures").countDocuments({ vocabularyId: { $in: rawIds } })) {
        throw new Error("Synthetic teaching word ID collision");
      }
      await db.collection("vocabulary").insertMany(rawIds.map((_id, index) => ({
        _id, userId: ids[index], word: "synthetic", meaning: "synthetic test only",
        example: `Synthetic ${identities[index].username} example.`, level: "beginner", source: "synthetic_qa",
        timesReviewed: 0, timesCorrect: 0, timesIncorrect: 0, isLearned: false,
        nextReviewDate: new Date(0), createdAt: new Date(), updatedAt: new Date(),
      })));
    }
    for (let i = 0; i < identities.length; i++) {
      setStage(`login_${i}`);
      await login(sessions[i], base, identities[i].email, passwords[i], ids[i]);
    }
    setStage("ownership");
    const owner = await sessions[0].json("/api/vocabulary-review?limit=20&includeNew=true");
    assertResult(owner, 200, (body) => body?.success && body.vocabularies?.some((word) => word._id === wordIds[0]));
    const other = await sessions[1].json("/api/vocabulary-review?limit=20&includeNew=true");
    assertResult(other, 200, (body) => body?.success &&
      body.vocabularies?.some((word) => word._id === wordIds[1]) &&
      !body.vocabularies?.some((word) => word._id === wordIds[0]));
    const post = (session, vocabularyId, quality, reviewEventId) => session.json("/api/vocabulary-review", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vocabularyId, quality, ...(reviewEventId ? { reviewEventId } : {}) }),
    });
    assertResult(await post(sessions[1], wordIds[0], 3), 404);
    setStage("stale_and_idempotency");
    assertResult(await post(sessions[0], wordIds[0], 3), 200,
      (body) => body?.success && body.vocabulary?.timesReviewed === 1);
    assertResult(await post(sessions[0], wordIds[0], 3, `v1:${wordIds[0]}:0`), 409);
    const key = `v1:${wordIds[0]}:1`;
    assertResult(await post(sessions[0], wordIds[0], 3, key), 200,
      (body) => body?.success && body.idempotent === false && body.vocabulary?.timesReviewed === 2);
    assertResult(await post(sessions[0], wordIds[0], 3, key), 200,
      (body) => body?.success && body.idempotent === true && body.vocabulary?.timesReviewed === 2);
    if (teachingRules) {
      await exerciseTeachingPair(sessions, teachingRules, db, ids, setStage);
    }
    return sessions;
  } catch (error) {
    sessions.forEach((session) => session.clear());
    throw error;
  }
}

async function runWithCleanup({ db, identities, nonce, qa, cleanupFn = cleanup }) {
  let qaPassed = false;
  let cleanupStatus = "not_started";
  let sessions = [];
  try {
    sessions = await qa();
    qaPassed = true;
  } catch { /* Only stage labels, never driver or response text, enter the public summary. */ }
  finally {
    try {
      await cleanupFn(db, identities, false, nonce, { allowPartial: true });
      const result = await cleanupFn(db, identities, true, nonce, { allowPartial: true });
      cleanupStatus = result.remainingAccounts === 0 && Object.values(result.remainingCounts).every((n) => n === 0)
        ? "database_cleared" : "verification_failed";
    } catch { cleanupStatus = "failed_retry_cleanup_with_nonce"; }
  }
  return { qaPassed, cleanupStatus, sessions };
}

async function main() {
  const nonce = randomBytes(4).toString("hex");
  const summary = { nonce, qa: "not_started", teaching: "not_run", stage: "validate", cleanup: "not_started",
    oldCookieCoreAccess: "not_checked", oldCookieTeachingAccess: "not_applicable",
    sessionRevocation: "PENDING_PREVIEW_SECRET_ROTATION_AND_OLD_COOKIE_CHECK" };
  let client;
  let interrupted = false;
  process.once("SIGINT", () => { interrupted = true; });
  process.once("SIGTERM", () => { interrupted = true; });
  try {
    const identities = validateScope(process.env, nonce);
    verifyPreviewHost(process.env);
    const base = validatePreviewUrl(process.env);
    const sharePath = validatePreviewShareUrl(process.env, base);
    const teachingRules = resolveTeachingQaRules(process.env);
    if (teachingRules && teachingRules.items.some((item) => item.taskFormat === 1 &&
        !item.contextText.toLowerCase().includes("synthetic"))) {
      throw new Error("Synthetic cloze rule must contain its seeded word");
    }
    const passwords = identities.map(() => `Qa1!${randomBytes(24).toString("base64url")}`);
    client = new MongoClient(process.env.MONGO_URI, { maxPoolSize: 1, serverSelectionTimeoutMS: 5000 });
    summary.stage = "connect";
    await client.connect();
    const db = client.db("classroom_preview");
    summary.stage = "preflight";
    if (await db.collection("users").countDocuments({ email: { $in: identities.map((i) => i.email) } })) {
      throw new Error("Synthetic identity collision");
    }
    const result = await runWithCleanup({ db, identities, nonce,
      qa: () => scenario({ base, sharePath, db, identities, passwords,
        setStage: (stage) => { if (interrupted) throw new Error("QA interrupted"); summary.stage = stage; },
        fetchImpl: fetch, teachingRules }) });
    summary.qa = result.qaPassed && !interrupted ? "passed" : "failed";
    if (teachingRules) summary.teaching = result.qaPassed && !interrupted ? "passed" : "failed";
    summary.cleanup = result.cleanupStatus;
    if (result.sessions.length && result.cleanupStatus === "database_cleared") {
      summary.stage = "post_cleanup_core_guard";
      const oldCookie = await result.sessions[0].json("/api/vocabulary-review?limit=1");
      summary.oldCookieCoreAccess = oldCookie.status === 401 ? "denied" : "NOT_DENIED";
      if (teachingRules) {
        const oldTeachingCookie = await result.sessions[0].json("/api/teaching-review?algorithm=dart");
        summary.oldCookieTeachingAccess = oldTeachingCookie.status === 401 ? "denied" : "NOT_DENIED";
      }
    }
    result.sessions.forEach((session) => session.clear());
  } catch { summary.qa = "failed"; }
  finally {
    if (client) try { await client.close(); } catch { /* No secret-bearing error output. */ }
    console.log(JSON.stringify(summary));
    if (!qaOutcomeIsComplete(summary, true)) process.exitCode = 1;
  }
}

if (require.main === module) main();
module.exports = { validatePreviewUrl, validatePreviewShareUrl, validateTeachingQaRules,
  resolveTeachingQaRules, qaOutcomeIsComplete, exerciseTeachingReview, exerciseTeachingPair,
  bootstrapProtection, makeSession, runWithCleanup, scenario };
