import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { getResearchModels } from "@/lib/researchDbModels";
import { GET as participants } from "@/app/api/admin/research/participants/route";
import { GET as compliance } from "@/app/api/admin/research/compliance/route";
import { GET as overview } from "@/app/api/admin/research/overview/route";
import { GET as judgeList, POST as judgeRun } from "@/app/api/admin/research/judge/route";

jest.mock("next-auth/jwt", () => ({ getToken: jest.fn() }));
jest.mock("@/lib/researchDbModels", () => ({ getResearchModels: jest.fn() }));
jest.mock("@/lib/llmJudge", () => ({ runLLMJudge: jest.fn() }));

const routes = [
  ["participants", participants],
  ["compliance", compliance],
  ["overview", overview],
  ["judge", judgeList],
] as const;

function request(path: string) {
  return new NextRequest(`http://localhost/api/admin/research/${path}`);
}

describe("research admin APIs fail closed before touching study DB", () => {
  const priorFlag = process.env.DART_RESEARCH_ENABLED;
  const priorSecret = process.env.NEXTAUTH_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DART_RESEARCH_ENABLED = "true";
    process.env.NEXTAUTH_SECRET = "synthetic-test-secret";
  });

  afterAll(() => {
    if (priorFlag === undefined) delete process.env.DART_RESEARCH_ENABLED;
    else process.env.DART_RESEARCH_ENABLED = priorFlag;
    if (priorSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = priorSecret;
  });

  it.each(routes)("rejects guest GET %s", async (_name, route) => {
    (getToken as jest.Mock).mockResolvedValue(null);
    const response = await route(request(_name));
    expect(response.status).toBe(403);
    expect(getResearchModels).not.toHaveBeenCalled();
  });

  it.each(routes)("rejects ordinary user GET %s", async (_name, route) => {
    (getToken as jest.Mock).mockResolvedValue({ role: "user" });
    const response = await route(request(_name));
    expect(response.status).toBe(403);
    expect(getResearchModels).not.toHaveBeenCalled();
  });

  it("rejects guest CSV and LLM POST before database or provider access", async () => {
    (getToken as jest.Mock).mockResolvedValue(null);
    const csv = await participants(request("participants?format=csv"));
    const post = await judgeRun(new NextRequest("http://localhost/api/admin/research/judge", {
      method: "POST", body: JSON.stringify({ batch: true }),
    }));
    expect(csv.status).toBe(403);
    expect(post.status).toBe(403);
    expect(getResearchModels).not.toHaveBeenCalled();
  });

  it("rejects admin route when research flag is absent", async () => {
    delete process.env.DART_RESEARCH_ENABLED;
    (getToken as jest.Mock).mockResolvedValue({ role: "admin" });
    const response = await participants(request("participants"));
    expect(response.status).toBe(404);
    expect(getResearchModels).not.toHaveBeenCalled();
  });
});
