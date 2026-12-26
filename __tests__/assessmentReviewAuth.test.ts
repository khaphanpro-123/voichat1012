jest.mock("next-auth/jwt",()=>({getToken:jest.fn()}));
jest.mock("@/lib/assessmentStore",()=>({assessmentModels:jest.fn()}));
jest.mock("@/lib/researchDbModels",()=>({getResearchModels:jest.fn()}));
jest.mock("@/lib/assessmentCurriculum",()=>({requireAssessmentCurriculum:jest.fn()}));
jest.mock("@/lib/materialApprovalStore",()=>({reviewsForAge:jest.fn()}));
import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { assessmentModels } from "@/lib/assessmentStore";
import { GET,POST } from "@/app/api/assessment-review/route";
beforeEach(()=>{jest.clearAllMocks();process.env.DART_RESEARCH_ENABLED="true";process.env.NEXTAUTH_SECRET="synthetic";});
afterAll(()=>{delete process.env.DART_RESEARCH_ENABLED;delete process.env.NEXTAUTH_SECRET;});
test.each([null,{sub:"synthetic-student",role:"user"}])("guest/student cannot view keys or change approvals",async token=>{
  (getToken as jest.Mock).mockResolvedValue(token);
  expect((await GET(new NextRequest("https://test/api/assessment-review?ageGroup=g7_9"))).status).toBe(403);
  expect((await POST(new NextRequest("https://test/api/assessment-review",{method:"POST"}))).status).toBe(403);
  expect(assessmentModels).not.toHaveBeenCalled();
});
test("default-off denies admin without storage access",async()=>{
  delete process.env.DART_RESEARCH_ENABLED;(getToken as jest.Mock).mockResolvedValue({sub:"admin",role:"admin"});
  expect((await GET(new NextRequest("https://test/api/assessment-review"))).status).toBe(403);expect(assessmentModels).not.toHaveBeenCalled();
});
test("teacher write checks origin before accessing storage",async()=>{
  (getToken as jest.Mock).mockResolvedValue({sub:"synthetic-teacher",role:"teacher"});
  expect((await POST(new NextRequest("https://test/api/assessment-review",{method:"POST",headers:{origin:"https://elsewhere"}}))).status).toBe(403);
  expect(assessmentModels).not.toHaveBeenCalled();
});
