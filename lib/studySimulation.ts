/** Browser-memory synthetic harness. Uses the same pure policy/stage functions
 * as the gated server, but never calls an API, creates credentials or writes DB. */
import {commonTaskType,selectCommonStudyItem,studyFeatureVector,studyTiming,studyStageWindow,practiceCoverage,validateStudyProtocol,type StudyProtocolManifest,type StudyAgeGroup,type StudyArm} from "./studyProtocol";
import type {PublicAssessmentForm} from "./ageAssessments";
import type {AgeVocabularyEntry} from "./ageVocabularyBank";
import {buildStudyExport} from "./studyExport";
export type SimAssets={banks:AgeVocabularyEntry[];forms:PublicAssessmentForm[];hashes:Record<string,string>};
export type SimStudy={ageGroup:StudyAgeGroup;now:string;origin:string;phase:string;protocol:StudyProtocolManifest;protocolHash:string;
  reviewed:boolean;invitation:string|null;claimed:boolean;baselineAt?:string;allocation?:any;assessments:any[];reviews:any[];receipts:any[];decisions:any[];events:any[];withdrawn:boolean;current?:any};
const iso=(n:number)=>new Date(n).toISOString();
export function createStudySimulation(assets:SimAssets,ageGroup:StudyAgeGroup):SimStudy {
 const origin="2030-01-01T09:00:00.000Z", words=assets.banks.filter(w=>w.ageGroup===ageGroup);
 const form=(stage:string)=>assets.forms.find(f=>f.ageGroup===ageGroup&&f.stage===stage)!;
 const protocol:StudyProtocolManifest={protocolId:"SIMULATION-NOT-A-STUDY",version:"synthetic-demo@1",ageGroup,design:"matched-when-hlr-dart",
   allocation:{method:"external-sequence-attested",sequenceRef:"SIMULATION-NO-APPROVAL"},commonWhat:"least-completed-due",commonHow:{taskCycle:[0,1]},
   features:{policy:"omit-unmeasured-zero",names:["bias","cefr","wordFreqLog","userAvgAcc","timesReviewedLog","recentJudgeComposite"]},
   weights:{theta:[1,0,0,.8,.5,0],alpha:.35,provenanceRef:"SIMULATION-NOT-TRAINED",status:"candidate-unvalidated"},
   timing:{targetRecall:.9,minIntervalHours:1,maxIntervalHours:48,firstIntervalHours:1},practice:{minimumCompletedPerItem:2},
   assessment:{immediateWindowHours:24,delayedAfterHours:72,delayedWindowHours:24,delayedAnchor:"practice-completed"},
   materials:words.map(w=>({itemId:w.id,senseId:w.senseId,revision:1,contentHash:assets.hashes[w.id]})),forms:{A:form("A").formHash,B:form("B").formHash,C:form("C").formHash}};
 validateStudyProtocol(protocol);
 return{ageGroup,now:origin,origin,phase:"review",protocol,protocolHash:"f".repeat(64),reviewed:false,invitation:null,claimed:false,
   assessments:[],reviews:[],receipts:[],decisions:[],events:[],withdrawn:false};
}
export function simulateStudy(state:SimStudy,action:string,assets:SimAssets,payload:any={}):SimStudy {
 const s:SimStudy=JSON.parse(JSON.stringify(state));
 if(s.withdrawn)throw new Error("Hồ sơ giả đã rút; hãy tạo phiên giả mới.");
 const time=()=>new Date(s.now).getTime(), log=(kind:string,detail:any={})=>s.events.push({kind,at:s.now,...detail});
 const code="SIM-PARTICIPANT",form=(stage:string)=>assets.forms.find(f=>f.ageGroup===s.ageGroup&&f.stage===stage)!;
 const counts=()=>Object.fromEntries(s.protocol.materials.map(m=>[m.itemId,s.reviews.filter(r=>r.vocabularyId===m.itemId).length]));
 if(action==="review") {if(s.phase!=="review")throw new Error("Phiên giả đã bắt đầu");s.reviewed=true;s.phase="invite";log("synthetic-teacher-review");}
 else if(action==="invite"){if(!s.reviewed||s.phase!=="invite")throw new Error("Chưa mô phỏng giáo viên duyệt");s.invitation="DEMO-STUDY-ONE-USE";s.phase="claim";log("synthetic-invitation-issued");}
 else if(action==="claim"){if(s.claimed||payload.invitation!==s.invitation||s.phase!=="claim")throw new Error("Lời mời sai hoặc đã dùng");s.claimed=true;s.phase="A";s.invitation=null;log("synthetic-invitation-claimed");}
 else if(action==="submit-test"){
   const stage=payload.stage;
   if(!["A","B","C"].includes(stage)||s.assessments.some(r=>r.stage===stage))throw new Error("Bài giả đã nộp hoặc không hợp lệ");
   if(stage==="A"){if(s.phase!=="A"||!s.claimed)throw new Error("Cần quyền baseline giả");}
   else {if(!s.allocation)throw new Error("Chưa phân bổ giả");studyStageWindow(s.protocol,stage,new Date(s.now),s.allocation,{baselineCompletedAt:s.baselineAt});}
   const f=form(stage);
   if(!Array.isArray(payload.responses)||payload.responses.length!==f.items.length||new Set(payload.responses.map((x:any)=>x.itemId)).size!==f.items.length||f.items.some(i=>!payload.responses.some((x:any)=>x.itemId===i.itemId&&(x.response===null||typeof x.response==="string"))))throw new Error("Phải nộp đủ mục, kể cả bỏ trống");
   const r={receiptId:`SIM-ASSESSMENT-${stage}`,participantCode:code,stage,ageGroup:s.ageGroup,condition:stage==="A"?"unallocated":s.allocation.condition,
    subjectType:stage==="A"?"admission":"participant",...(stage!=="A"?{protocolHash:s.protocolHash,studyAllocationId:s.allocation.allocationId}:{}),formId:f.formId,formHash:f.formHash,formVersion:f.version,approvalRevision:1,planRevision:1,
    issuedAt:s.now,displayedAt:s.now,submittedAt:s.now,closedReason:"submitted",supportUsed:"none",responses:payload.responses,
    scoring:{availableAt:s.now,itemScores:f.items.map(i=>({itemId:i.itemId,construct:i.construct,status:payload.responses.find((r:any)=>r.itemId===i.itemId)?.response===null?"unanswered":"manual_pending",points:null,maxPoints:i.rubric.maxPoints}))}};
   s.assessments.push(r);log(`synthetic-${stage}-submitted`,{receiptId:r.receiptId});
   if(stage==="A"){s.baselineAt=s.now;s.phase="allocate";}else s.phase=stage==="C"?"complete":"wait-C";
 }
 else if(action==="allocate"){
   if(!s.baselineAt||s.allocation||s.phase!=="allocate"||!["hlr","dart"].includes(payload.condition))throw new Error("Phải nộp A một lần trước khi phân bổ giả");
   s.now=iso(time()+1000);s.allocation={allocationId:"SIM-ALLOCATION",participantCode:code,condition:payload.condition,ageGroup:s.ageGroup,
    protocolHash:s.protocolHash,baselineReceiptId:"SIM-ASSESSMENT-A",allocatedAt:s.now,practiceOpensAt:s.now,practiceClosesAt:iso(time()+24*3600000),status:"active"};
   s.phase="practice";log("synthetic-allocation",{condition:payload.condition,baselineReceiptId:"SIM-ASSESSMENT-A"});
 }
 else if(action==="practice"){
   if(!s.allocation||s.phase!=="practice"||time()>=new Date(s.allocation.practiceClosesAt).getTime())throw new Error("Ngoài giai đoạn luyện tập giả");
   const completed=counts(), candidates=s.protocol.materials.map(m=>({itemId:m.itemId,completed:completed[m.itemId],due:true}));
   // Demo clock can move to the next due item; the real endpoint uses server time only.
   const dueAt=(id:string)=>{const history=s.reviews.filter(r=>r.vocabularyId===id);return history.length?new Date(history[history.length-1].nextReviewDate).getTime():time();};
   for(const c of candidates)c.due=dueAt(c.itemId)<=time();
   let id=selectCommonStudyItem(candidates);
   if(!id){s.now=iso(Math.min(...candidates.map(c=>dueAt(c.itemId))));for(const c of candidates)c.due=dueAt(c.itemId)<=time();id=selectCommonStudyItem(candidates);}
   if(!id||time()>=new Date(s.allocation.practiceClosesAt).getTime())throw new Error("Không có mục giả đủ điều kiện");
   const history=s.reviews.filter(r=>r.vocabularyId===id), dPrev=history.length?history[history.length-1].retrievalType:undefined;
   const type=commonTaskType(s.protocol,history.length), features=studyFeatureVector(history), timing=studyTiming(s.protocol,s.allocation.condition as StudyArm,features,dPrev);
   const predictionDeltaDays=history.length?(time()-new Date(history[history.length-1].createdAt).getTime())/86400000:0;
   const nextTiming=studyTiming(s.protocol,s.allocation.condition as StudyArm,studyFeatureVector([...history,{recall:payload.recall===0?0:1}]),history.length?type:undefined);
   const word=assets.banks.find(w=>w.id===id)!, receiptId=`SIM-PRACTICE-${s.reviews.length+1}`;
   const receipt={receiptId,participantCode:code,vocabularyId:id,condition:s.allocation.condition,retrievalType:type,dPrev:dPrev??null,protocolHash:s.protocolHash,
    issuedAt:s.now,servedAt:s.now,featureSnapshotAt:s.now,predictedRecall:dPrev===undefined?null:Math.pow(2,-predictionDeltaDays/timing.halfLife),isActive:false,submittedAt:iso(time()+1000),closedReason:"submitted"};
   s.receipts.push(receipt);s.decisions.push({decisionId:receiptId,participantCode:code,decisionType:"WHAT",itemId:id,senseId:word.senseId,decisionAt:s.now,snapshotCutoff:s.now,policyName:"matched-common-what-how",policyVersion:s.protocolHash,materialVersion:word.materialVersion,
    candidateSnapshot:candidates,proposedAction:{itemId:id,type},finalAction:{itemId:id,type}});
   s.now=receipt.submittedAt;
   s.reviews.push({userId:code,receiptId,vocabularyId:id,condition:s.allocation.condition,retrievalType:type,dPrev:dPrev??null,recall:payload.recall===0?0:1,quality:payload.recall===0?1:4,
    featureVector:features,featureNames:s.protocol.features.names,featureSnapshotAt:receipt.featureSnapshotAt,scheduledAt:receipt.issuedAt,servedAt:receipt.servedAt,createdAt:s.now,
    serverDeltaDays:predictionDeltaDays,
    nextReviewDate:iso(time()+nextTiming.intervalDays*86400000),weightsVersion:"SYNTHETIC-UNTRAINED",schedulerVersion:"matched-when-proposal",protocolHash:s.protocolHash});
   s.current={word:word.word,type,dPrev:dPrev??"cold-start",nextReviewDate:s.reviews[s.reviews.length-1].nextReviewDate};log("synthetic-practice-completed",{receiptId,itemId:id,type,dPrev:dPrev??null});
 }
 else if(action==="complete-practice"){
   if(!s.allocation||s.phase!=="practice"||!practiceCoverage(s.protocol,counts()))throw new Error("Cần đủ lượt giả cho từng mục trước khi đóng luyện tập");
   if(time()<new Date(s.allocation.practiceClosesAt).getTime())throw new Error("Chưa tới mốc đóng luyện tập giả");
   s.allocation.practiceCompletedAt=s.now;s.phase="B";log("synthetic-practice-closed");
 }
 else if(action==="advance"){
   if(!s.allocation)throw new Error("Chưa phân bổ giả");
   const goal=payload.to==="practice-close"?new Date(s.allocation.practiceClosesAt).getTime():s.allocation.practiceCompletedAt?new Date(s.allocation.practiceCompletedAt).getTime()+s.protocol.assessment.delayedAfterHours*3600000:NaN;
   if(!Number.isFinite(goal)||goal<time())throw new Error("Không có mốc thời gian hợp lệ");s.now=iso(goal);log("SIMULATED-CLOCK-ADVANCE",{to:payload.to});
 }
 else if(action==="withdraw"){s.withdrawn=true;s.phase="withdrawn";log("synthetic-withdrawal");}
 else throw new Error("Unknown simulation action");
 return s;
}
export function exportStudySimulation(s:SimStudy){
 if(!s.allocation)throw new Error("Chưa có phân bổ giả để xuất");
 const result=buildStudyExport({protocol:{protocolHash:s.protocolHash,manifest:s.protocol},allocations:[s.allocation],
  admissions:[{participantCode:"SIM-PARTICIPANT",ageGroup:s.ageGroup,status:s.withdrawn?"withdrawn":"claimed",provisionedAt:s.origin,baselineCompletedAt:s.baselineAt,evidence:{synthetic:true}}],
  assessments:s.assessments,plans:[],decisions:s.decisions,reviews:s.reviews,receipts:s.receipts},id=>`DEMO-${id}`,true);
 return {...result,simulationNotice:"Browser memory only; example parameters are not approved or trained; not a research dataset",events:s.events.map(e=>({kind:e.kind,relativeDay:(new Date(e.at).getTime()-new Date(s.origin).getTime())/86400000}))};
}
