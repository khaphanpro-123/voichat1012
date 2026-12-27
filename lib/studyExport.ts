/** Explicit export projection: never serialize Mongo documents or response text. */
export type StudyExportSource = {
  protocol: any; allocations: any[]; admissions: any[]; assessments: any[];
  plans: any[]; decisions: any[]; reviews: any[]; receipts: any[]; practiceResponses?: any[];
};
const date = (v: unknown) => { const n = typeof v === "string" || v instanceof Date ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; };
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const text = (v: unknown) => typeof v === "string" ? v.slice(0, 200) : null;
const vector = (v: unknown) => Array.isArray(v) && v.every(x => number(x) !== null) ? [...v] : null;
const action = (a:any) => a?{itemId:text(a.itemId),type:number(a.type),target:text(a.target),action:text(a.action)}:null;
function protocolProjection(m: any) {
  if (!m) return null;
  return { version: text(m.version), ageGroup: text(m.ageGroup), design: text(m.design),
    allocationMethod: text(m.allocation?.method), commonWhat: text(m.commonWhat),
    taskCycle: vector(m.commonHow?.taskCycle), humanRubricVersion:text(m.commonHow?.humanRubricVersion), featurePolicy: text(m.features?.policy),
    featureNames: Array.isArray(m.features?.names) ? m.features.names.map(text) : null,
    weights: { theta: vector(m.weights?.theta), alpha: number(m.weights?.alpha), status: text(m.weights?.status) },
    timing: { targetRecall: number(m.timing?.targetRecall), minIntervalHours: number(m.timing?.minIntervalHours),
      maxIntervalHours: number(m.timing?.maxIntervalHours), firstIntervalHours: number(m.timing?.firstIntervalHours) },
    minimumCompletedPerItem: number(m.practice?.minimumCompletedPerItem),
    assessment: { immediateWindowHours: number(m.assessment?.immediateWindowHours), delayedAfterHours: number(m.assessment?.delayedAfterHours),
      delayedWindowHours: number(m.assessment?.delayedWindowHours), delayedAnchor: text(m.assessment?.delayedAnchor) },
    materials: Array.isArray(m.materials) ? m.materials.map((x: any) => ({ itemId: text(x.itemId), senseId: text(x.senseId), revision: number(x.revision), contentHash: text(x.contentHash) })) : [],
    forms: { A: text(m.forms?.A), B: text(m.forms?.B), C: text(m.forms?.C) } };
}
export function buildStudyExport(source: StudyExportSource, pseudonym: (id: string) => string, synthetic = false) {
  const allocations = source.allocations;
  const codes = new Set(allocations.map(a => a.participantCode));
  const admitted = source.admissions.filter(a => codes.has(a.participantCode));
  const anchors = new Map<string, number>();
  for (const a of allocations) {
    const admission = admitted.find(x => x.participantCode === a.participantCode);
    const anchor = date(admission?.provisionedAt) ?? date(admission?.createdAt) ?? date(a.allocatedAt) ?? date(a.createdAt);
    if (anchor === null) throw new Error("Missing subject time origin");
    anchors.set(a.participantCode, anchor);
  }
  const pid = (code: string) => pseudonym(`subject:${code}`);
  const ref = (v: unknown) => typeof v === "string" && v ? pseudonym(`record:${v}`) : null;
  const offset = (code: string, v: unknown) => { const n = date(v), a = anchors.get(code); return n !== null && a !== undefined ? (n - a) / 86400000 : null; };
  const subject = (r: any) => r.participantCode ?? r.userId;
  const include = (r: any) => codes.has(subject(r));
  const linkedBaselineIds = new Set(allocations.map(a=>a.baselineReceiptId));
  const inProtocol = (r:any) => include(r)&&r.protocolHash===source.protocol.protocolHash;
  const assess = source.assessments.filter(r=>include(r)&&((r.stage==="A"&&linkedBaselineIds.has(r.receiptId))||r.protocolHash===source.protocol.protocolHash));
  const missingBaseline = allocations.filter(a => !assess.some(r => r.receiptId === a.baselineReceiptId && r.participantCode === a.participantCode && r.stage === "A" && r.submittedAt));
  return {
    schemaVersion: "longitudinal-export@1.0.0",
    evidenceLevel: synthetic ? "SYNTHETIC_TEST_ONLY" : "RESTRICTED_RECORD_EXPORT_NOT_VALIDATED_RESULTS",
    timeBasis: "days since each subject provisionedAt; no absolute timestamps; restricted pseudonymous export, not anonymous/public data",
    safeguards: { rawResponsesIncluded: false, invitationOrCredentialIncluded: false, externalEvidenceReferencesIncluded: false, inferentialResultsProduced: false },
    protocol: { protocolHash: text(source.protocol.protocolHash), status:text(source.protocol.status), version: text(source.protocol.manifest?.version ?? source.protocol.version),
      manifest: protocolProjection(source.protocol.manifest) },
    subjects: admitted.map(a => ({ participant: pid(a.participantCode), ageGroup: text(a.ageGroup), status: text(a.status),
      baselineCompletedDay: offset(a.participantCode, a.baselineCompletedAt), evidenceRecorded: !!a.evidence })),
    allocations: allocations.map(a => ({ participant: pid(a.participantCode), condition: text(a.condition), ageGroup: text(a.ageGroup),
      protocolHash: text(a.protocolHash), baselineReceipt: ref(a.baselineReceiptId),
      allocatedDay: offset(a.participantCode, a.allocatedAt ?? a.createdAt), practiceOpensDay: offset(a.participantCode, a.practiceOpensAt),
      practiceClosesDay: offset(a.participantCode, a.practiceClosesAt), practiceCompletedDay: offset(a.participantCode, a.practiceCompletedAt),
      status: text(a.status) })),
    assessments: assess.map(r => ({ participant: pid(r.participantCode), receipt: ref(r.receiptId), stage: text(r.stage),
      ageGroup: text(r.ageGroup), condition: text(r.condition), subjectType: text(r.subjectType),
      formId: text(r.formId), formHash: text(r.formHash), formVersion: text(r.formVersion),
      approvalRevision: number(r.approvalRevision), planRevision: number(r.planRevision),
      issuedDay: offset(r.participantCode, r.issuedAt), displayedDay: offset(r.participantCode, r.displayedAt),
      submittedDay: offset(r.participantCode, r.submittedAt), scoredDay: offset(r.participantCode, r.scoring?.availableAt),
      closedReason: text(r.closedReason), supportUsed: text(r.supportUsed),
      items: Array.isArray(r.scoring?.itemScores) ? r.scoring.itemScores.map((s: any) => ({ itemId: text(s.itemId), construct: text(s.construct), status: text(s.status), points: number(s.points), maxPoints: number(s.maxPoints) })) : [],
      total: null, productiveScoring: "Do not interpret pending productive items as zero or as an overall composite" })),
    plans: source.plans.filter(include).map(p => ({ participant: pid(p.participantCode), ageGroup: text(p.ageGroup), revision: number(p.revision),
      baselineClosesDay: offset(p.participantCode, p.baselineClosesAt), trainingCompletedDay: offset(p.participantCode, p.trainingCompletedAt),
      immediateWindowHours: number(p.immediateWindowHours), delayedAfterHours: number(p.delayedAfterHours), delayedWindowHours: number(p.delayedWindowHours),
      curriculumLinks: Array.isArray(p.curriculumLinks) ? p.curriculumLinks.map((l: any) => ({ targetId: text(l.targetId), materialItemId: text(l.materialItemId), materialSenseId: text(l.materialSenseId), materialRevision: number(l.materialRevision) })) : [] })),
    reviews: source.reviews.filter(inProtocol).map(r => ({ participant: pid(subject(r)), receipt: ref(r.receiptId), vocabularyId: text(r.vocabularyId), condition: text(r.condition),
      retrievalType: number(r.retrievalType), dPrev: number(r.dPrev), recall: number(r.recall), quality: number(r.quality),
      featureVector: vector(r.featureVector), featureNames: Array.isArray(r.featureNames) ? r.featureNames.map(text) : null,
      featureSnapshotDay: offset(subject(r), r.featureSnapshotAt), scheduledDay: offset(subject(r), r.scheduledAt), servedDay: offset(subject(r), r.servedAt),
      completedDay: offset(subject(r), r.completedAt??r.createdAt), gradedDay:offset(subject(r),r.gradedAt??r.createdAt), serverDeltaDays: number(r.serverDeltaDays),
      weightsVersion: text(r.weightsVersion), schedulerVersion: text(r.schedulerVersion), taskPolicyVersion: text(r.taskPolicyVersion),
      protocolHash: text(r.protocolHash), contextId: text(r.contextId) })),
    decisions: source.decisions.filter(r=>include(r)&&r.policyVersion===source.protocol.protocolHash).map(r => ({ participant: pid(subject(r)), decision: ref(r.decisionId), decisionType: text(r.decisionType),
      itemId: text(r.itemId), senseId: text(r.senseId), policyName: text(r.policyName), policyVersion: text(r.policyVersion),
      weightsVersion: text(r.weightsVersion), materialVersion: text(r.materialVersion),
      decisionDay: offset(subject(r), r.decisionAt), snapshotCutoffDay: offset(subject(r), r.snapshotCutoff),
      proposedAction:action(r.proposedAction),finalAction:action(r.finalAction),
      candidateSnapshot:Array.isArray(r.candidateSnapshot)?r.candidateSnapshot.map((x:any)=>({itemId:text(x.itemId),senseId:text(x.senseId),completed:number(x.completed),due:typeof x.due==="boolean"?x.due:null,score:number(x.score)})):null,
      reasonCode:r.policyName==="matched-common-what-how"?"least-completed-due; stable-item-id-tie; same count-based task cycle; no probability in WHAT/HOW":null })),
    trainingReceipts: source.receipts.filter(inProtocol).map(r => ({ participant: pid(r.participantCode), receipt: ref(r.receiptId), vocabularyId: text(r.vocabularyId), condition: text(r.condition),
      retrievalType: number(r.retrievalType), dPrev: number(r.dPrev), protocolHash: text(r.protocolHash), materialVersion: text(r.materialVersion),
      issuedDay: offset(r.participantCode, r.issuedAt), displayedDay: offset(r.participantCode, r.servedAt ?? r.displayedAt),
      submittedDay: offset(r.participantCode, r.submittedAt??r.consumedAt), expiresDay: offset(r.participantCode, r.expiresAt),
      featureSnapshotDay: offset(r.participantCode, r.featureSnapshotAt), predictedRecall: number(r.predictedRecall),
      isActive: r.isActive === true, closedReason: text(r.closedReason) })),
    practiceResponses: (source.practiceResponses??[]).filter(inProtocol).map(r=>({participant:pid(r.participantCode),response:ref(r.responseId),receipt:ref(r.receiptId),
      vocabularyId:text(r.vocabularyId),retrievalType:number(r.retrievalType),status:text(r.status),rubricVersion:text(r.rubricVersion),recall:number(r.recall),
      submittedDay:offset(r.participantCode,r.submittedAt),gradedDay:offset(r.participantCode,r.gradedAt)})),
    dataQuality: { allocationCount: allocations.length, assessmentCount: assess.length,
      originalBaselineLinked: missingBaseline.length === 0,
      missingBaselineParticipants: missingBaseline.map(a => pid(a.participantCode)),
      caveat: "Structural linkage checks only. No psychometric, ethical or statistical validation is inferred." },
  };
}
