/** Real Mongoose schema validation only; no connection and no persisted records. */
import Participant from "@/app/models/Participant";
import ReviewLog from "@/app/models/ReviewLog";
import ResearchTimingState from "@/app/models/ResearchTimingState";
test("new allocated Participant validates without invented CEFR, score or consent content",()=>{
 const p=new Participant({participantCode:"SIM-schema",condition:"dart",ageGroup:"g7_9",studyAllocationId:"SIM-allocation",studyProtocolHash:"a".repeat(64),admissionId:"SIM-admission",baselineReceiptId:"SIM-A",enrolledAt:new Date("2030-01-01T00:00:00Z")});
 expect(p.validateSync()).toBeUndefined();const d=p.toObject();expect(d.cefrLevel).toBeUndefined();expect(d.pretestScore).toBeUndefined();expect(d.consentDocHash).toBeUndefined();
});
test("practice completion, grade availability and receipt identity survive strict ReviewLog schema",()=>{
 const r=new ReviewLog({userId:"SIM-schema",vocabularyId:"SIM-word",word:"sample",deltaDays:1,retrievalType:1,recall:1,
  studyAllocationId:"SIM-allocation",protocolHash:"a".repeat(64),receiptId:"SIM-receipt",completedAt:new Date("2030-01-01T00:00:00Z"),gradedAt:new Date("2030-01-01T02:00:00Z"),scoringSource:"synthetic-test"});
 expect(r.validateSync()).toBeUndefined();const d=r.toObject();expect(d.receiptId).toBe("SIM-receipt");expect(d.completedAt).not.toEqual(d.gradedAt);
});
test("matched timing state uses its explicit schema version",()=>{
 const r=new ResearchTimingState({participantCode:"SIM-schema",vocabularyId:"SIM-word",condition:"dart",stateVersion:"matched-study@1",interval:1,nextReviewDate:new Date("2030-01-02T00:00:00Z"),lastRetrievalType:0,halfLife:2,predictedRecall:.7,lastReceiptId:"SIM-receipt"});
 expect(r.validateSync()).toBeUndefined();
});
