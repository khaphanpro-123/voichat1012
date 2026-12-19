import { issueVocabularyDecision, completeVocabularyDecision, appendVocabularyCaptureEvent, vocabularyCaptureIndexSpecs,
  type VocabularyProtocol, type VocabularyAllocation } from "@/lib/researchVocabularyCapture";

const now = new Date("2027-01-04T00:00:00Z");
const authority = { source: "server-approved-registry" as const, participantId: "0123456789abcdef01234567",
  cohortId: "abcdef0123456789abcdef01", consentVerifiedAt: now, guardianConsentVerifiedAt: now, assentVerifiedAt: now };
const protocol: VocabularyProtocol = { id: "synthetic-protocol", version: "v1", status: "frozen",
  comparison: "scaffolding-language", durationWeeks: 15, startsAt: now };
const allocation: VocabularyAllocation = { source: "server-approved-registry", id: "synthetic-allocation",
  participantId: authority.participantId, cohortId: authority.cohortId, grade: 2, unit: "participant-item-set", unitId: "synthetic-unit",
  itemSetId: "set-a", sequenceId: "vi-then-en", period: 1,
  itemIds: ["synthetic-book"], itemSetVersion: "v1", counterbalanceVersion: "v1", sequence: "vi-en",
  targetLanguage: "en", scaffoldingLanguage: "vi", timing: "dart", contentPolicy: "carts-prototype", allocationVersion: "v1" };
const context = { env: { DART_RESEARCH_ENABLED: "true", DART_RESEARCH_V1_ENABLED: "true",
  RESEARCH_MONGO_URI: "mongodb+srv://synthetic.mongodb.net/research_synthetic", RESEARCH_MONGO_DB: "research_synthetic" }, authority, protocol, allocation };
const input = { eventId: "synthetic-decision", itemId: "synthetic-book", contentVersion: "v1", senseId: "sense1", contextId: "context1",
  taskFormat: "cloze" as const, selectedMode: "text" as const, selectionRuleVersion: "v1", timingModelVersion: "fixed-demo-v1",
  scheduledAt: now, issuedAt: new Date(+now + 86400000) };
const response = { responseEventId: "synthetic-response", completedAt: new Date(+input.issuedAt + 1000),
  nextScheduledAt: new Date(+input.issuedAt + 86400000), correct: true, scoreSource: "server-objective" as const,
  scoringVersion: "v1", audioPlayedReportedByClient: false };

describe("proposed primary bilingual capture kernel (synthetic, no DB or routes)", () => {
  it("requires both flags, isolated DB and verified minor permissions", () => {
    for (const changed of [{ ...context, env: {} }, { ...context, authority: null },
      { ...context, authority: { ...authority, guardianConsentVerifiedAt: undefined } },
      { ...context, authority: { ...authority, withdrawnAt: now } }]) {
      expect(() => issueVocabularyDecision(changed, input, null)).toThrow();
    }
  });
  it("refuses a draft or unresolved language comparison", () => {
    expect(() => issueVocabularyDecision({ ...context, protocol: { ...protocol, comparison: null } }, input, null)).toThrow();
    expect(() => issueVocabularyDecision({ ...context, protocol: { ...protocol, status: "draft" } }, input, null)).toThrow();
  });
  it.each([2, 3, 4])("accepts proposed grade %i without treating grade as allocation", grade => {
    const event = issueVocabularyDecision({ ...context, allocation: { ...allocation, grade: grade as 2 } }, input, null);
    expect(event.allocation).toMatchObject({ grade, unit: "participant-item-set", targetLanguage: "en", scaffoldingLanguage: "vi" });
  });
  it("keeps English targets and records both scaffolding conditions for the same pupil", () => {
    const first = issueVocabularyDecision(context, input, null);
    const second = issueVocabularyDecision({ ...context, allocation: { ...allocation,
      id: "synthetic-allocation-2", scaffoldingLanguage: "en", itemSetId: "set-b", period: 2 } }, input, null);
    expect(first.participantId).toBe(second.participantId);
    expect(second.allocation).toMatchObject({ targetLanguage: "en", scaffoldingLanguage: "en", itemSetId: "set-b", period: 2 });
    expect(() => issueVocabularyDecision({ ...context, allocation: { ...allocation, targetLanguage: "vi" as never } }, input, null)).toThrow();
  });
  it("binds each issued item and scaffolding condition to the server registry set and sequence", () => {
    expect(() => issueVocabularyDecision(context, { ...input, itemId: "not-in-set" }, null)).toThrow();
    expect(() => issueVocabularyDecision({ ...context, allocation: { ...allocation, scaffoldingLanguage: "en" } }, input, null)).toThrow();
    const reversed = issueVocabularyDecision({ ...context, allocation: { ...allocation, sequence: "en-vi", scaffoldingLanguage: "en" } }, input, null);
    expect(reversed.allocation.scaffoldingLanguage).toBe("en");
    expect(() => issueVocabularyDecision({ ...context, allocation: { ...allocation, itemIds: [input.itemId, input.itemId] } }, input, null)).toThrow();
  });
  it("aligns previous format with the same learner, item and target language before current response", () => {
    const prior = { participantId: authority.participantId, cohortId: authority.cohortId,
      protocolId: protocol.id, protocolVersion: protocol.version, contentVersion: input.contentVersion,
      itemId: input.itemId, targetLanguage: "en" as const,
      responseEventId: "synthetic-prior", completedAt: now, taskFormat: "recognition" as const };
    const event = issueVocabularyDecision(context, input, prior);
    expect(event.elapsedSincePreviousDays).toBe(1);
    expect(event.previousCompletedFormat).toBe("recognition");
    expect(completeVocabularyDecision(context, event, response).correct).toBe(true);
    for (const patch of [{ participantId: "other" }, { cohortId: "other" }, { protocolVersion: "other" }, { contentVersion: "other" }, { itemId: "other" }, { targetLanguage: "vi" as const }, { completedAt: input.issuedAt }]) {
      expect(() => issueVocabularyDecision(context, input, { ...prior, ...patch })).toThrow();
    }
  });
  it("retains first exposure as missing prior, never fabricates elapsed days", () => {
    const event = issueVocabularyDecision(context, input, null);
    expect(event.previousCompletedFormat).toBeNull();
    expect(event.elapsedSincePreviousDays).toBeNull();
  });
  it("derives week boundaries from server time and rejects outside 15 weeks", () => {
    for (const week of [1, 2, 15]) expect(issueVocabularyDecision(context,
      { ...input, issuedAt: new Date(+now + (week - 1) * 7 * 86400000) }, null).week).toBe(week);
    for (const offset of [-1, 15 * 7 * 86400000]) expect(() => issueVocabularyDecision(context,
      { ...input, issuedAt: new Date(+now + offset) }, null)).toThrow();
  });
  it("allowlists fields and excludes raw responses, names and client asserted scores", () => {
    const decision = issueVocabularyDecision(context, { ...input, learnerName: "SHOULD_NOT_STORE", rawAnswer: "SHOULD_NOT_STORE" } as any, null);
    const event = completeVocabularyDecision(context, decision, { ...response, rawAnswer: "SHOULD_NOT_STORE" } as any);
    expect(JSON.stringify([decision, event])).not.toContain("SHOULD_NOT_STORE");
    expect(event.serverElapsedMs).toBe(1000);
    expect(event.decisionEventId).toBe(decision.eventId);
  });
  it("rejects changed allocation, impossible audio claims and non-server scoring", () => {
    const decision = issueVocabularyDecision(context, input, null);
    expect(() => completeVocabularyDecision({ ...context, allocation: { ...allocation, scaffoldingLanguage: "en" } }, decision, response)).toThrow();
    expect(() => completeVocabularyDecision(context, decision, { ...response, audioPlayedReportedByClient: true })).toThrow();
    expect(() => completeVocabularyDecision(context, decision, { ...response, scoreSource: "client" as never })).toThrow();
    expect(() => completeVocabularyDecision(context, { ...decision, issuedAt: "bad-date" }, response)).toThrow();
    for (const issuedAt of [null, 0, new Date(+now - 1).toISOString()]) {
      expect(() => completeVocabularyDecision(context, { ...decision, issuedAt } as any, response)).toThrow();
    }
  });
  it("defines unique event and one-completion-per-decision constraints for a future atomic adapter", () => {
    expect(vocabularyCaptureIndexSpecs[0]).toMatchObject({ key: { eventId: 1 }, unique: true });
    expect(vocabularyCaptureIndexSpecs[1]).toMatchObject({ unique: true, partialFilterExpression: { kind: "response-completed" } });
  });
  it("replays identical synthetic events once and rejects changed or second completions", () => {
    const decision = issueVocabularyDecision(context, input, null);
    const event = completeVocabularyDecision(context, decision, response);
    const issued = appendVocabularyCaptureEvent([], decision);
    const completed = appendVocabularyCaptureEvent(issued, event);
    expect(completed).toHaveLength(2);
    expect(appendVocabularyCaptureEvent(completed, event)).toBe(completed);
    expect(() => appendVocabularyCaptureEvent(completed, { ...event, correct: false })).toThrow();
    expect(() => appendVocabularyCaptureEvent(completed, { ...event, eventId: "second-response" })).toThrow();
    expect(() => appendVocabularyCaptureEvent([], event)).toThrow();
    expect(() => appendVocabularyCaptureEvent(issued, { ...event, participantId: "another-pupil" })).toThrow();
  });
});
