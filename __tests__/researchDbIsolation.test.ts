import { resolveResearchDbConfig } from "@/lib/researchDb";

const isolated = {
  RESEARCH_MONGO_URI: "mongodb+srv://synthetic:synthetic@research-test.mongodb.net/research_v1",
  RESEARCH_MONGO_DB: "research_v1",
  MONGO_URI: "mongodb+srv://synthetic:synthetic@product-test.mongodb.net/viettalk",
  MONGO_DB: "viettalk",
};

describe("research database isolation contract (no connection)", () => {
  it("requires explicit research variables even when generic product variables exist", () => {
    expect(() => resolveResearchDbConfig({ MONGO_URI: isolated.MONGO_URI, MONGO_DB: "viettalk" })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_URI: undefined })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_DB: undefined })).toThrow();
  });

  it("rejects a product URI or database reused as research", () => {
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_URI: isolated.MONGO_URI })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_DB: "viettalk" })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_DB: "classroom_preview" })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, MONGO_DB: "research_v1" })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_URI:
      "mongodb+srv://synthetic:synthetic@research-test.mongodb.net/viettalk" })).toThrow();
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_URI:
      "mongodb+srv://synthetic:synthetic@research-test.mongodb.net/classroom_preview" })).toThrow();
  });

  it("accepts only an explicit isolated Atlas target", () => {
    expect(resolveResearchDbConfig(isolated)).toEqual({ uri: isolated.RESEARCH_MONGO_URI,
      dbName: isolated.RESEARCH_MONGO_DB });
    expect(() => resolveResearchDbConfig({ ...isolated, RESEARCH_MONGO_URI: "mongodb://localhost:27017/research_v1" })).toThrow();
  });
});
