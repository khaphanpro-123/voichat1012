import {createStudySimulation,simulateStudy,exportStudySimulation} from "@/lib/studySimulation";
import {getAllAgeVocabulary} from "@/lib/ageVocabularyBank";
import {getAgeAssessment,publicAssessmentForm} from "@/lib/ageAssessments";
import {materialHash} from "@/lib/materialApproval";
import type {StudyAgeGroup} from "@/lib/studyProtocol";
const groups:StudyAgeGroup[]=["g7_9","g11_12","g15_16","g18_19"], banks=getAllAgeVocabulary();
const assets={banks,hashes:Object.fromEntries(banks.map(w=>[w.id,materialHash(w)])),forms:groups.flatMap(g=>(["A","B","C"] as const).map(s=>publicAssessmentForm(getAgeAssessment(g,s))))};
const responses=(g:StudyAgeGroup,stage:string)=>assets.forms.find(f=>f.ageGroup===g&&f.stage===stage)!.items.map(i=>({itemId:i.itemId,response:null}));
function baseline(g:StudyAgeGroup){let s=createStudySimulation(assets,g);for(const a of ["review","invite"])s=simulateStudy(s,a,assets);s=simulateStudy(s,"claim",assets,{invitation:s.invitation});return simulateStudy(s,"submit-test",assets,{stage:"A",responses:responses(g,"A")});}
function practice(g:StudyAgeGroup){let s=simulateStudy(baseline(g),"allocate",assets,{condition:"dart"});for(let n=0;n<12;n++)s=simulateStudy(s,"practice",assets,{recall:n%3?1:0});return s;}
test.each(groups)("synthetic entire chain %s preserves original A, lag and export links",g=>{
 let s=practice(g);
 expect(()=>simulateStudy(s,"complete-practice",assets)).toThrow("mốc đóng");
 expect(s.reviews).toHaveLength(12);
 for(const m of s.protocol.materials){const rows=s.reviews.filter(r=>r.vocabularyId===m.itemId);expect(rows).toHaveLength(2);expect(rows[0].dPrev).toBeNull();expect(rows[1].dPrev).toBe(rows[0].retrievalType);}
 s=simulateStudy(s,"advance",assets,{to:"practice-close"});s=simulateStudy(s,"complete-practice",assets);
 s=simulateStudy(s,"submit-test",assets,{stage:"B",responses:responses(g,"B")});
 expect(()=>simulateStudy(s,"submit-test",assets,{stage:"C",responses:responses(g,"C")})).toThrow("window");
 s=simulateStudy(s,"advance",assets,{to:"delayed-open"});s=simulateStudy(s,"submit-test",assets,{stage:"C",responses:responses(g,"C")});
 const out=exportStudySimulation(s);expect(s.phase).toBe("complete");expect(out.evidenceLevel).toBe("SYNTHETIC_TEST_ONLY");expect(out.dataQuality.originalBaselineLinked).toBe(true);
 expect(out.assessments.map(x=>x.stage)).toEqual(["A","B","C"]);expect(out.assessments[0].condition).toBe("unallocated");expect(out.reviews).toHaveLength(12);
 expect(JSON.stringify(out)).not.toContain('"responses"');expect(JSON.stringify(out)).not.toContain("DEMO-STUDY-ONE-USE");
});
test("allocation/claim replay, missing practice and withdrawal fail closed",()=>{
 let s=baseline("g7_9");expect(()=>simulateStudy(s,"claim",assets,{invitation:"DEMO-STUDY-ONE-USE"})).toThrow();
 s=simulateStudy(s,"allocate",assets,{condition:"hlr"});expect(()=>simulateStudy(s,"allocate",assets,{condition:"dart"})).toThrow();
 s=simulateStudy(s,"advance",assets,{to:"practice-close"});expect(()=>simulateStudy(s,"complete-practice",assets)).toThrow("đủ lượt");
 s=simulateStudy(s,"withdraw",assets);expect(()=>simulateStudy(s,"practice",assets)).toThrow("đã rút");
});
test("missing immediate B does not erase eligible delayed C",()=>{
 let s=practice("g18_19");s=simulateStudy(s,"advance",assets,{to:"practice-close"});s=simulateStudy(s,"complete-practice",assets);s=simulateStudy(s,"advance",assets,{to:"delayed-open"});
 s=simulateStudy(s,"submit-test",assets,{stage:"C",responses:responses("g18_19","C")});expect(s.assessments.map(r=>r.stage)).toEqual(["A","C"]);
});
