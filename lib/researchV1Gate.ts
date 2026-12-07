// Contract scaffold only. Existing enrol/schedule/review routes MUST NOT import
// this as a substitute for a verified, server-side approval workflow.
import { resolveResearchDbConfig } from "./researchDb";

export type VerifiedResearchAuthority = {
  source: "server-approved-registry";
  participantId: string;
  cohortId: string;
  consentVerifiedAt: Date;
  guardianConsentVerifiedAt?: Date;
  assentVerifiedAt?: Date;
  withdrawnAt?: Date;
};

const opaqueId = /^[a-f0-9]{24}$/i;

export function requireResearchV1Authority(
  env: Record<string, string | undefined>,
  authority: VerifiedResearchAuthority | null,
  options: { minor: boolean }
) {
  if (env.DART_RESEARCH_ENABLED !== "true" || env.DART_RESEARCH_V1_ENABLED !== "true") {
    throw new Error("Research v1 is disabled");
  }
  resolveResearchDbConfig(env);
  if (!authority || authority.source !== "server-approved-registry" ||
      !opaqueId.test(authority.participantId) || !opaqueId.test(authority.cohortId) ||
      !(authority.consentVerifiedAt instanceof Date) ||
      !Number.isFinite(authority.consentVerifiedAt.getTime()) || authority.withdrawnAt) {
    throw new Error("Verified research authorization required");
  }
  if (options.minor && (!(authority.guardianConsentVerifiedAt instanceof Date) ||
      !(authority.assentVerifiedAt instanceof Date) ||
      !Number.isFinite(authority.guardianConsentVerifiedAt.getTime()) ||
      !Number.isFinite(authority.assentVerifiedAt.getTime()))) {
    throw new Error("Verified guardian consent and assent required");
  }
  return { participantId: authority.participantId, cohortId: authority.cohortId };
}

export function requireResearchAdmin(env: Record<string, string | undefined>, role: string | null) {
  if (env.DART_RESEARCH_ENABLED !== "true" || env.DART_RESEARCH_V1_ENABLED !== "true" || role !== "admin") {
    throw new Error("Research admin authorization required");
  }
  resolveResearchDbConfig(env);
}
