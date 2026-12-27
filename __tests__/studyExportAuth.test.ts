import {NextRequest} from "next/server";
import {POST} from "@/app/api/teaching/study-export/route";
import {requireResearchAdmin} from "@/lib/researchAdminAuth";
import {connectResearchDB} from "@/lib/researchDb";
jest.mock("@/lib/researchAdminAuth",()=>({requireResearchAdmin:jest.fn()}));
jest.mock("@/lib/researchDb",()=>({connectResearchDB:jest.fn()}));
const previous = {...process.env};
beforeEach(()=>{jest.clearAllMocks();process.env.RESEARCH_LONGITUDINAL_ENABLED="true";process.env.RESEARCH_MONGO_URI="mongodb://synthetic.invalid/research_only";process.env.RESEARCH_MONGO_DB="synthetic_research";process.env.RESEARCH_SALT="synthetic-only-export-key-0000000000000";(requireResearchAdmin as jest.Mock).mockResolvedValue(null);});
afterAll(()=>{process.env=previous;});
const req=(origin="http://localhost",body:any={protocolHash:"a".repeat(64)})=>new NextRequest("http://localhost/api/teaching/study-export",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)});
test("default-off before storage/auth and unauthorized users cannot export",async()=>{
 delete process.env.RESEARCH_LONGITUDINAL_ENABLED;expect((await POST(req())).status).toBe(404);expect(requireResearchAdmin).not.toHaveBeenCalled();
 process.env.RESEARCH_LONGITUDINAL_ENABLED="true";(requireResearchAdmin as jest.Mock).mockResolvedValue(new Response("Forbidden",{status:403}));
 expect((await POST(req())).status).toBe(403);expect(connectResearchDB).not.toHaveBeenCalled();
});
test("origin, isolated database and strict scoped input required",async()=>{
 expect((await POST(req("https://foreign.invalid"))).status).toBe(403);
 process.env.RESEARCH_MONGO_DB=process.env.MONGO_DB??"viettalk";expect((await POST(req())).status).toBe(409);
 process.env.RESEARCH_MONGO_DB="synthetic_research";expect((await POST(req(undefined,{protocolHash:"a".repeat(64),raw:true}))).status).toBe(400);
 expect(connectResearchDB).not.toHaveBeenCalled();
});
test("admin export reads one protocol cohort in a snapshot and projects away private fields",async()=>{
 const session={withTransaction:jest.fn(async(fn:()=>Promise<any>)=>fn()),endSession:jest.fn(async()=>{})};
 const tables:any={studyprotocols:[{protocolHash:"a".repeat(64),manifest:{version:"synthetic@1"}}],
  studyallocations:[{participantCode:"PRIVATE-CODE",baselineReceiptId:"A0",createdAt:"2030-01-01T00:00:00Z",invitationDigest:"SECRET-DIGEST"}],
  admissions:[{participantCode:"PRIVATE-CODE",provisionedAt:"2030-01-01T00:00:00Z",evidence:{guardianConsentRef:"SECRET-EVIDENCE"}}],
  assessmentreceipts:[{participantCode:"PRIVATE-CODE",receiptId:"A0",stage:"A",submittedAt:"2030-01-02T00:00:00Z",responses:["SECRET-ANSWER"]}]};
 const queries:any[]=[];const conn={startSession:async()=>session,collection:(name:string)=>({
  findOne:async(filter:any,options:any)=>{queries.push({name,filter,options});return tables[name]?.[0]??null;},
  find:(filter:any,options:any)=>{queries.push({name,filter,options});const q={limit:()=>q,toArray:async()=>tables[name]??[]};return q;}
 })};(connectResearchDB as jest.Mock).mockResolvedValue(conn);
 const r=await POST(req()),d=await r.json();expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toBe("no-store");
 expect(d.dataQuality.originalBaselineLinked).toBe(true);expect(JSON.stringify(d)).not.toContain("SECRET-");expect(JSON.stringify(d)).not.toContain("PRIVATE-CODE");
 expect(queries.find(q=>q.name==="studyallocations").filter).toEqual({protocolHash:"a".repeat(64)});
 expect(queries.find(q=>q.name==="assessmentreceipts").filter).toEqual({participantCode:{$in:["PRIVATE-CODE"]}});
 expect(queries.every(q=>q.options.session===session)).toBe(true);expect(session.withTransaction.mock.calls[0][1]).toEqual({readConcern:{level:"snapshot"}});
 expect(session.endSession).toHaveBeenCalled();
});
