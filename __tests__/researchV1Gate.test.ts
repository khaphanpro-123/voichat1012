import { requireResearchAdmin, requireResearchV1Authority } from "@/lib/researchV1Gate";

const env = {
  DART_RESEARCH_ENABLED: "true", DART_RESEARCH_V1_ENABLED: "true",
  RESEARCH_MONGO_URI: "mongodb+srv://synthetic:synthetic@research-test.mongodb.net/research_v1",
  RESEARCH_MONGO_DB: "research_v1", MONGO_DB: "viettalk",
};
const authority = {
  source: "server-approved-registry" as const,
  participantId: "0123456789abcdef01234567", cohortId: "abcdef0123456789abcdef01",
  consentVerifiedAt: new Date("2026-01-01T00:00:00Z"),
  guardianConsentVerifiedAt: new Date("2026-01-01T00:00:00Z"),
  assentVerifiedAt: new Date("2026-01-01T00:00:00Z"),
};

describe("research v1 scaffold (no database access)", () => {
  it("defaults off and rejects generic Mongo configuration", () => {
    expect(() => requireResearchV1Authority({}, authority, { minor: true })).toThrow();
    expect(() => requireResearchV1Authority({ ...env, RESEARCH_MONGO_URI: undefined }, authority, { minor: true })).toThrow();
  });
  it("rejects client assertions, missing minor approvals, and withdrawal", () => {
    expect(() => requireResearchV1Authority(env, null, { minor: false })).toThrow();
    expect(() => requireResearchV1Authority(env, { ...authority, source: "client" as never }, { minor: false })).toThrow();
    expect(() => requireResearchV1Authority(env, { ...authority, guardianConsentVerifiedAt: undefined }, { minor: true })).toThrow();
    expect(() => requireResearchV1Authority(env, { ...authority, withdrawnAt: new Date() }, { minor: false })).toThrow();
  });
  it("permits only a server-verified authority under both flags", () => {
    expect(requireResearchV1Authority(env, authority, { minor: true })).toEqual({
      participantId: authority.participantId, cohortId: authority.cohortId,
    });
  });
  it("requires admin role and isolated config for research administration", () => {
    expect(() => requireResearchAdmin(env, null)).toThrow();
    expect(() => requireResearchAdmin(env, "teacher")).toThrow();
    expect(() => requireResearchAdmin({ ...env, RESEARCH_MONGO_DB: "viettalk" }, "admin")).toThrow();
    expect(requireResearchAdmin(env, "admin")).toBeUndefined();
  });
});
