import jwt from "jsonwebtoken";
import { validateAdmissionEvidence, newAdmissionInvitation, invitationDigest, issueBaselineCredential, verifyBaselineCredential, type AdmissionEvidence } from "@/lib/admission";

const syntheticSecret = "synthetic-admission-signing-secret-000000000000";
const previousSecret = process.env.ADMISSION_TOKEN_SECRET;
const now = new Date("2026-01-02T00:00:00Z");
function evidence(): AdmissionEvidence { return { protocolVersion: "synthetic-protocol-v1", ageRecordRef: "synthetic-age-ref",
  ageCheckedAt: "2026-01-01T00:00:00Z", sitePermissionRef: "synthetic-site-ref", ethicsDispositionRef: "synthetic-ethics-ref",
  consentVersion: "synthetic-consent-v1", consentAt: "2026-01-01T00:00:00Z", guardianConsentRef: "synthetic-guardian-ref", childAssentRef: "synthetic-assent-ref" }; }
beforeEach(() => { process.env.ADMISSION_TOKEN_SECRET = syntheticSecret; jest.useFakeTimers(); jest.setSystemTime(now); });
afterEach(() => { jest.useRealTimers(); });
afterAll(() => { if (previousSecret === undefined) delete process.env.ADMISSION_TOKEN_SECRET; else process.env.ADMISSION_TOKEN_SECRET = previousSecret; });

test.each(["g7_9", "g11_12", "g15_16"])("%s requires both external guardian consent and child assent references", group => {
  expect(() => validateAdmissionEvidence(group, evidence(), now)).not.toThrow();
  expect(() => validateAdmissionEvidence(group, { ...evidence(), childAssentRef: undefined }, now)).toThrow();
  expect(() => validateAdmissionEvidence(group, { ...evidence(), guardianConsentRef: undefined }, now)).toThrow();
});
test("adult consent is explicit; guardian evidence alone cannot substitute", () => {
  expect(() => validateAdmissionEvidence("g18_19", evidence(), now)).toThrow();
  expect(() => validateAdmissionEvidence("g18_19", { ...evidence(), adultConsentRef: "synthetic-adult-ref" }, now)).not.toThrow();
});
test("unknown evidence fields, raw-name fields, invalid group and missing references rejected", () => {
  expect(() => validateAdmissionEvidence("g7_9", { ...evidence(), guardianName: "synthetic-name" } as AdmissionEvidence, now)).toThrow();
  expect(() => validateAdmissionEvidence("g7_9", { ...evidence(), studentName: "synthetic-name" } as AdmissionEvidence, now)).toThrow();
  expect(() => validateAdmissionEvidence("g7_9", { ...evidence(), sitePermissionRef: "" }, now)).toThrow();
  expect(() => validateAdmissionEvidence("unknown", evidence(), now)).toThrow();
});
test("future, missing and timezone-free evidence dates fail closed", () => {
  for (const value of ["2026-01-03T00:00:00Z", "2026-01-01T00:00:00", "invalid", ""]) {
    expect(() => validateAdmissionEvidence("g7_9", { ...evidence(), consentAt: value }, now)).toThrow();
    expect(() => validateAdmissionEvidence("g7_9", { ...evidence(), ageCheckedAt: value }, now)).toThrow();
  }
});
test("invitation is opaque and only its digest is intended for storage", () => {
  const first = newAdmissionInvitation(), second = newAdmissionInvitation();
  expect(first.invitation).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(first.invitationDigest).toBe(invitationDigest(first.invitation));
  expect(first.invitationDigest).not.toBe(first.invitation);
  expect(first.participantCode).toMatch(/^A-[a-f0-9]{16}$/);
  expect(second.invitation).not.toBe(first.invitation);
});
test("functional credential is scoped to baseline and expires; signature tampering rejected", () => {
  const token = issueBaselineCredential("synthetic-admission", 2, new Date(now.getTime() + 3600000), now);
  expect(verifyBaselineCredential(token)).toEqual({ admissionId: "synthetic-admission", epoch: 2, purpose: "baseline-only" });
  const payload = jwt.decode(token) as jwt.JwtPayload;
  expect(payload).toMatchObject({ iss: "viettalk-admission", aud: "dart-baseline", purpose: "baseline-only" });
  expect(payload).not.toHaveProperty("condition"); expect(payload).not.toHaveProperty("cefrLevel"); expect(payload).not.toHaveProperty("score");
  expect(verifyBaselineCredential(token + "corrupt")).toBeNull();
  jest.setSystemTime(new Date(now.getTime() + 3600000));
  expect(verifyBaselineCredential(token)).toBeNull();
});
test("wrong audience/purpose and insecure signing configuration cannot authorize baseline", () => {
  const token = jwt.sign({ admissionId: "synthetic", epoch: 1, purpose: "practice" }, syntheticSecret,
    { algorithm: "HS256", issuer: "viettalk-admission", audience: "dart-baseline", expiresIn: 60 });
  expect(verifyBaselineCredential(token)).toBeNull();
  const wrongAudience = jwt.sign({ admissionId: "synthetic", epoch: 1, purpose: "baseline-only" }, syntheticSecret,
    { algorithm: "HS256", issuer: "viettalk-admission", audience: "practice", expiresIn: 60 });
  expect(verifyBaselineCredential(wrongAudience)).toBeNull();
  delete process.env.ADMISSION_TOKEN_SECRET;
  expect(verifyBaselineCredential(token)).toBeNull();
  expect(() => issueBaselineCredential("synthetic", 1, new Date(now.getTime() + 10000), now)).toThrow();
});
test("credential epochs and windows must be explicit and bounded", () => {
  for (const epoch of [0, -1, 1.5]) expect(() => issueBaselineCredential("synthetic", epoch, new Date(now.getTime() + 10000), now)).toThrow();
  for (const hours of [0, -1, 25]) expect(() => issueBaselineCredential("synthetic", 1, new Date(now.getTime() + hours * 3600000), now)).toThrow();
});
