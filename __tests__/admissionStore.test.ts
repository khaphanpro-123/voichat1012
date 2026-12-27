jest.mock("@/lib/researchDb",()=>({connectResearchDB:jest.fn()}));
import {connectResearchDB} from "@/lib/researchDb";
import {admissionModel,admissionClaimBucket} from "@/lib/admissionStore";
const original={uri:process.env.RESEARCH_MONGO_URI,db:process.env.RESEARCH_MONGO_DB,appDb:process.env.MONGO_DB};
beforeEach(()=>{jest.clearAllMocks();delete process.env.RESEARCH_MONGO_URI;delete process.env.RESEARCH_MONGO_DB;process.env.MONGO_DB="teaching_app";});
afterAll(()=>{for(const [key,value] of Object.entries({RESEARCH_MONGO_URI:original.uri,RESEARCH_MONGO_DB:original.db,MONGO_DB:original.appDb})){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
test("no admission connection can silently reuse an application URI",async()=>{
  await expect(admissionModel()).rejects.toThrow(/Explicit isolated/);expect(connectResearchDB).not.toHaveBeenCalled();
});
test("explicit URI still needs an explicit isolated DB name",async()=>{
  process.env.RESEARCH_MONGO_URI="mongodb://synthetic.invalid/research";
  await expect(admissionClaimBucket()).rejects.toThrow();expect(connectResearchDB).not.toHaveBeenCalled();
});
test("application DB name is rejected case-insensitively",async()=>{
  process.env.RESEARCH_MONGO_URI="mongodb://synthetic.invalid/research";process.env.RESEARCH_MONGO_DB="TEACHING_APP";
  await expect(admissionModel()).rejects.toThrow();expect(connectResearchDB).not.toHaveBeenCalled();
});
test("explicit isolated configuration uses the research connection only",async()=>{
  process.env.RESEARCH_MONGO_URI="mongodb://synthetic.invalid/research";process.env.RESEARCH_MONGO_DB="synthetic_research";
  const marker={synthetic:true};(connectResearchDB as jest.Mock).mockResolvedValue({models:{Admission:marker}});
  await expect(admissionModel()).resolves.toBe(marker);expect(connectResearchDB).toHaveBeenCalledTimes(1);
});
