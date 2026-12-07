// Pure analysis contract. No route imports this; synthetic verification only.
// issuedAt is a decision timestamp, not proof that a learner saw the task.
export type CompletedRetrieval = {
  participantId: string;
  itemId: string;
  eventId: string;
  issuedAt: number;
  answeredAt: number;
  taskFormat: string;
  outcomeCorrect: boolean;
};

export type LaggedPredictionRow = {
  participantId: string;
  itemId: string;
  priorEventId: string;
  outcomeEventId: string;
  previousCompletedTaskFormat: string;
  elapsedDays: number;
  nextOutcomeCorrect: boolean;
};

export function buildLaggedPredictionRows(events: CompletedRetrieval[]): LaggedPredictionRow[] {
  const byPair = new Map<string, CompletedRetrieval[]>();
  const ids = new Set<string>();
  for (const event of events) {
    if (!event.participantId || !event.itemId || !event.eventId || !event.taskFormat ||
        !Number.isFinite(event.issuedAt) || !Number.isFinite(event.answeredAt) ||
        event.issuedAt > event.answeredAt || typeof event.outcomeCorrect !== "boolean" ||
        ids.has(event.eventId)) {
      throw new Error("Invalid or duplicate completed retrieval");
    }
    ids.add(event.eventId);
    const key = JSON.stringify([event.participantId, event.itemId]);
    byPair.set(key, [...(byPair.get(key) ?? []), event]);
  }
  const rows: LaggedPredictionRow[] = [];
  for (const history of byPair.values()) {
    history.sort((a, b) => a.answeredAt - b.answeredAt);
    for (let i = 1; i < history.length; i++) {
      const prior = history[i - 1];
      const outcome = history[i];
      if (prior.answeredAt >= outcome.issuedAt) {
        throw new Error("Outcome was issued before previous retrieval completed");
      }
      rows.push({
        participantId: prior.participantId, itemId: prior.itemId,
        priorEventId: prior.eventId, outcomeEventId: outcome.eventId,
        previousCompletedTaskFormat: prior.taskFormat,
        elapsedDays: (outcome.issuedAt - prior.answeredAt) / 86400000,
        nextOutcomeCorrect: outcome.outcomeCorrect,
      });
    }
  }
  return rows;
}
