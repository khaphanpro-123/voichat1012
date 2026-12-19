// Server-side capture contract only. No HTTP route or classroom import enables
// this kernel. A verified registry, frozen protocol and isolated DB are required.
import { requireResearchV1Authority, type VerifiedResearchAuthority } from "./researchV1Gate";

type Language = "vi" | "en";
type Format = "recognition" | "cloze" | "production" | "rewrite";
type Mode = "text" | "text_audio";
export type VocabularyProtocol = {
  id: string; version: string; status: "draft" | "frozen";
  comparison: null | "scaffolding-language";
  durationWeeks: 15; startsAt: Date;
};
export type VocabularyAllocation = {
  source: "server-approved-registry"; id: string;
  participantId: string; cohortId: string; grade: 2 | 3 | 4;
  unit: "participant-item-set"; unitId: string;
  itemSetId: string; sequenceId: string; period: 1 | 2;
  itemIds: string[]; itemSetVersion: string; counterbalanceVersion: string;
  sequence: "vi-en" | "en-vi";
  targetLanguage: "en"; scaffoldingLanguage: Language;
  timing: "sm2" | "hlr" | "dart";
  contentPolicy: "teacher-fixed" | "carts-prototype";
  allocationVersion: string;
};
type Context = { env: Record<string, string | undefined>; authority: VerifiedResearchAuthority | null;
  protocol: VocabularyProtocol; allocation: VocabularyAllocation };
const id = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value);
const time = (value: unknown): value is Date => value instanceof Date && Number.isFinite(value.getTime());
const has = (values: readonly unknown[], value: unknown) => values.includes(value);

function authorize(context: Context, now: Date) {
  const owner = requireResearchV1Authority(context.env, context.authority, { minor: true });
  const { protocol: p, allocation: a } = context;
  if (!time(now) || !time(p.startsAt) || p.durationWeeks !== 15 || p.status !== "frozen" ||
      p.comparison !== "scaffolding-language" || !id(p.id) || !id(p.version) ||
      a.source !== "server-approved-registry" || a.participantId !== owner.participantId || a.cohortId !== owner.cohortId ||
      !has([2, 3, 4], a.grade) || a.unit !== "participant-item-set" || !id(a.id) || !id(a.unitId) || !id(a.allocationVersion) ||
      !id(a.itemSetId) || !id(a.sequenceId) || !has([1, 2], a.period) ||
      !id(a.itemSetVersion) || !id(a.counterbalanceVersion) || !has(["vi-en", "en-vi"], a.sequence) ||
      !Array.isArray(a.itemIds) || !a.itemIds.length || a.itemIds.length > 500 ||
      !a.itemIds.every(id) || new Set(a.itemIds).size !== a.itemIds.length ||
      a.targetLanguage !== "en" || !has(["vi", "en"], a.scaffoldingLanguage) ||
      !has(["sm2", "hlr", "dart"], a.timing) || !has(["teacher-fixed", "carts-prototype"], a.contentPolicy)) {
    throw new Error("Frozen protocol and verified allocation required");
  }
  const expectedScaffolding = a.sequence.split("-")[a.period - 1];
  if (a.scaffoldingLanguage !== expectedScaffolding) throw new Error("Condition conflicts with frozen sequence");
  const elapsed = now.getTime() - p.startsAt.getTime();
  if (elapsed < 0 || elapsed >= 15 * 7 * 86400000) throw new Error("Outside proposed 15-week capture window");
  return { ...owner, protocolId: p.id, protocolVersion: p.version, comparison: p.comparison,
    allocation: { id: a.id, grade: a.grade, unit: a.unit, unitId: a.unitId,
      itemSetId: a.itemSetId, sequenceId: a.sequenceId, period: a.period,
      itemSetVersion: a.itemSetVersion, counterbalanceVersion: a.counterbalanceVersion, sequence: a.sequence,
      targetLanguage: a.targetLanguage, scaffoldingLanguage: a.scaffoldingLanguage,
      timing: a.timing, contentPolicy: a.contentPolicy, allocationVersion: a.allocationVersion },
    week: Math.floor(elapsed / (7 * 86400000)) + 1 };
}

export type VocabularyDecision = ReturnType<typeof issueVocabularyDecision>;
export type VocabularyResponse = ReturnType<typeof completeVocabularyDecision>;
export function issueVocabularyDecision(context: Context, input: {
  eventId: string; itemId: string; contentVersion: string; senseId: string; contextId: string;
  taskFormat: Format; selectedMode: Mode; selectionRuleVersion: string;
  timingModelVersion: string; scheduledAt: Date; issuedAt: Date;
}, prior: null | { participantId: string; cohortId: string; protocolId: string; protocolVersion: string;
  contentVersion: string; itemId: string; targetLanguage: Language;
  responseEventId: string; completedAt: Date; taskFormat: Format }) {
  const scope = authorize(context, input.issuedAt);
  if (!context.allocation.itemIds.includes(input.itemId) || ![input.eventId, input.itemId, input.contentVersion, input.senseId, input.contextId,
      input.selectionRuleVersion, input.timingModelVersion].every(id) || !time(input.scheduledAt) ||
      !has(["recognition", "cloze", "production", "rewrite"], input.taskFormat) ||
      !has(["text", "text_audio"], input.selectedMode)) throw new Error("Invalid server decision");
  if (prior && (prior.participantId !== scope.participantId || prior.itemId !== input.itemId ||
      prior.cohortId !== scope.cohortId || prior.protocolId !== scope.protocolId || prior.protocolVersion !== scope.protocolVersion ||
      prior.contentVersion !== input.contentVersion ||
      prior.targetLanguage !== scope.allocation.targetLanguage || !time(prior.completedAt) ||
      prior.completedAt.getTime() >= input.issuedAt.getTime() || !id(prior.responseEventId) ||
      !has(["recognition", "cloze", "production", "rewrite"], prior.taskFormat))) throw new Error("Invalid previous completed retrieval");
  // Allowlist fields: no learner names, raw answers, prompt text or client clocks.
  return { kind: "decision-issued" as const, ...scope, eventId: input.eventId, itemId: input.itemId,
    contentVersion: input.contentVersion, senseId: input.senseId, contextId: input.contextId,
    taskFormat: input.taskFormat, selectedMode: input.selectedMode,
    selectionRuleVersion: input.selectionRuleVersion, timingModelVersion: input.timingModelVersion,
    scheduledAt: input.scheduledAt.toISOString(), issuedAt: input.issuedAt.toISOString(),
    previousResponseEventId: prior?.responseEventId ?? null, previousCompletedFormat: prior?.taskFormat ?? null,
    elapsedSincePreviousDays: prior ? (input.issuedAt.getTime() - prior.completedAt.getTime()) / 86400000 : null };
}

export function completeVocabularyDecision(context: Context, decision: VocabularyDecision, input: {
  responseEventId: string; completedAt: Date; nextScheduledAt: Date;
  scoreSource: "server-objective" | "verified-human-rubric";
  correct: boolean; scoringVersion: string; audioPlayedReportedByClient: boolean;
}) {
  const scope = authorize(context, input.completedAt);
  if (typeof decision.issuedAt !== "string" || !time(new Date(decision.issuedAt))) throw new Error("Invalid issue timestamp");
  authorize(context, new Date(decision.issuedAt));
  // A future route must load this snapshot from its server-owned receipt store;
  // it must never deserialize a caller-supplied decision as trusted provenance.
  if (decision.kind !== "decision-issued" || decision.participantId !== scope.participantId ||
      decision.cohortId !== scope.cohortId || decision.protocolId !== scope.protocolId ||
      decision.protocolVersion !== scope.protocolVersion || decision.comparison !== scope.comparison ||
      JSON.stringify(decision.allocation) !== JSON.stringify(scope.allocation) ||
      !id(input.responseEventId) || input.responseEventId === decision.eventId || !id(input.scoringVersion) ||
      !has(["server-objective", "verified-human-rubric"], input.scoreSource) ||
      !id(decision.eventId) || !id(decision.itemId) || !context.allocation.itemIds.includes(decision.itemId) ||
      !has(["text", "text_audio"], decision.selectedMode) ||
      typeof input.correct !== "boolean" || typeof input.audioPlayedReportedByClient !== "boolean" ||
      (input.audioPlayedReportedByClient && decision.selectedMode !== "text_audio") ||
      !time(input.nextScheduledAt) || input.nextScheduledAt.getTime() < input.completedAt.getTime() ||
      new Date(decision.issuedAt).getTime() > input.completedAt.getTime()) throw new Error("Invalid response or changed allocation");
  return { kind: "response-completed" as const, ...scope, eventId: input.responseEventId,
    decisionEventId: decision.eventId, itemId: decision.itemId,
    completedAt: input.completedAt.toISOString(), nextScheduledAt: input.nextScheduledAt.toISOString(),
    correct: input.correct, scoreSource: input.scoreSource, scoringVersion: input.scoringVersion,
    audioPlayedReportedByClient: input.audioPlayedReportedByClient,
    serverElapsedMs: input.completedAt.getTime() - new Date(decision.issuedAt).getTime() };
}

// Future persistence adapters must atomically enforce these keys. They must
// register on the isolated research connection, never lib/db or teachingDb.
export const vocabularyCaptureIndexSpecs = [
  { key: { eventId: 1 }, unique: true },
  { key: { participantId: 1, decisionEventId: 1 }, unique: true,
    partialFilterExpression: { kind: "response-completed" } },
  { key: { participantId: 1, itemId: 1, issuedAt: 1 } },
] as const;

// Pure synthetic ledger reducer, not database persistence or a transaction.
// A production adapter must load server receipts and enforce the index specs
// atomically before it can report any event as saved.
export function appendVocabularyCaptureEvent(log: (VocabularyDecision | VocabularyResponse)[], event: VocabularyDecision | VocabularyResponse) {
  const existing = log.find(row => row.eventId === event.eventId);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(event)) throw new Error("Conflicting event replay");
    return log;
  }
  if (event.kind === "response-completed") {
    const decision = log.find(row => row.eventId === event.decisionEventId);
    if (!decision || decision.kind !== "decision-issued" || decision.participantId !== event.participantId ||
        decision.cohortId !== event.cohortId || decision.itemId !== event.itemId ||
        decision.protocolId !== event.protocolId || decision.protocolVersion !== event.protocolVersion ||
        JSON.stringify(decision.allocation) !== JSON.stringify(event.allocation) ||
        log.some(row => row.kind === "response-completed" && row.decisionEventId === event.decisionEventId)) {
      throw new Error("Missing decision or completion conflict");
    }
  }
  return [...log, event];
}
