import { buildStudyExport } from "@/lib/studyExport";
const hash = (s: string) => `synthetic-ref-${s.length}-${s.charCodeAt(s.length-1)}`;
function fixture() { return { protocol: { protocolHash: "p".repeat(64), externalApprovalRef:"SECRET-APPROVAL", manifest:{ version:"synthetic@1", allocation:{sequenceRef:"SECRET-SEQUENCE"}, weights:{provenanceRef:"SECRET-PROVENANCE"} } },
  allocations: [{participantCode:"PRIVATE-CODE",baselineReceiptId:"A-original",condition:"hlr",createdAt:"2026-01-01T00:00:00Z",handoffDigest:"SECRET-DIGEST"}],
  admissions:[{participantCode:"PRIVATE-CODE",provisionedAt:"2026-01-01T00:00:00Z",ageGroup:"g7_9",evidence:{guardianConsentRef:"SECRET-GUARDIAN"},invitationDigest:"SECRET-INVITE"}],
  assessments:[{participantCode:"PRIVATE-CODE",receiptId:"A-original",stage:"A",condition:"unallocated",submittedAt:"2026-01-02T00:00:00Z",responses:[{response:"SECRET-ANSWER"}],scoring:{itemScores:[{itemId:"i",construct:"productive_use",status:"manual_pending",points:null,maxPoints:8}]}}],
  plans:[],decisions:[],reviews:[],receipts:[] }; }
test("joins original unallocated A and exports explicit synthetic provenance without raw records",()=>{
 const x=buildStudyExport(fixture(),hash,true), s=JSON.stringify(x);
 expect(x.evidenceLevel).toBe("SYNTHETIC_TEST_ONLY"); expect(x.dataQuality.originalBaselineLinked).toBe(true);
 expect(x.assessments[0].submittedDay).toBe(1); expect(x.assessments[0].items[0].points).toBeNull();
 for(const key of ["PRIVATE-CODE","SECRET-","2026-01-01","responses","invitationDigest","sequenceRef","provenanceRef","externalApprovalRef"])expect(s).not.toContain(key);
 expect(x.allocations[0].baselineReceipt).toEqual(x.assessments[0].receipt);
});
test("missing baseline is flagged, never manufactured",()=>{
 const f=fixture(); f.assessments=[];const x=buildStudyExport(f,hash);
 expect(x.dataQuality.originalBaselineLinked).toBe(false);expect(x.dataQuality.missingBaselineParticipants).toHaveLength(1);
 expect(x.assessments).toHaveLength(0);
});
test("excludes other subjects and rejects missing time origin",()=>{
 const f=fixture();f.assessments.push({...f.assessments[0],participantCode:"OTHER",receiptId:"SECRET-OTHER"});
 expect(buildStudyExport(f,hash).assessments).toHaveLength(1);
 delete (f.allocations[0] as any).createdAt; delete (f.admissions[0] as any).provisionedAt;
 expect(()=>buildStudyExport(f,hash)).toThrow("time origin");
});
test("legacy audit or outcomes from the same code cannot contaminate this protocol",()=>{
 const f:any=fixture();f.reviews=[{userId:"PRIVATE-CODE",protocolHash:"other",recall:1}];f.decisions=[{participantCode:"PRIVATE-CODE",policyVersion:"old-acis"}];
 f.assessments.push({participantCode:"PRIVATE-CODE",stage:"B",protocolHash:"old",submittedAt:"2026-01-02T00:00:00Z"});
 const x=buildStudyExport(f,hash);expect(x.reviews).toHaveLength(0);expect(x.decisions).toHaveLength(0);expect(x.assessments).toHaveLength(1);
});
