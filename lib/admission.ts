import { createHash, randomBytes, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
export type AdmissionGroup = "g7_9" | "g11_12" | "g15_16" | "g18_19";
export type AdmissionEvidence = { protocolVersion: string; ageRecordRef: string; ageCheckedAt: string;
  sitePermissionRef: string; ethicsDispositionRef: string; consentVersion: string; consentAt: string;
  adultConsentRef?: string; guardianConsentRef?: string; childAssentRef?: string };
const reference = (s: unknown) => typeof s === "string" && s.trim().length >= 3 && s.length <= 160 && !/[\r\n]/.test(s);
export function validateAdmissionEvidence(group: string, e: AdmissionEvidence, now = new Date()) {
  const fields=["protocolVersion","ageRecordRef","ageCheckedAt","sitePermissionRef","ethicsDispositionRef","consentVersion","consentAt","adultConsentRef","guardianConsentRef","childAssentRef"];
  if (!["g7_9", "g11_12", "g15_16", "g18_19"].includes(group) || !e ||
      Object.keys(e).some(k=>!fields.includes(k)) ||
      ![e.protocolVersion,e.ageRecordRef,e.sitePermissionRef,e.ethicsDispositionRef,e.consentVersion].every(reference)) throw new Error("Evidence references required");
  for (const date of [e.ageCheckedAt,e.consentAt]) {
    if (typeof date !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(date) || !Number.isFinite(new Date(date).getTime()) || new Date(date)>now) throw new Error("Invalid evidence date");
  }
  if (group === "g18_19" ? !reference(e.adultConsentRef) : !reference(e.guardianConsentRef) || !reference(e.childAssentRef)) throw new Error("Age-specific consent/assent references required");
}
export function invitationDigest(value: string) { return createHash("sha256").update(value).digest("hex"); }
export function newAdmissionInvitation() {
  const invitation = randomBytes(32).toString("base64url");
  return { admissionId: randomUUID(), participantCode: `A-${randomBytes(8).toString("hex")}`, invitation, invitationDigest: invitationDigest(invitation) };
}
function secret() {
  const value = process.env.ADMISSION_TOKEN_SECRET;
  if (!value || value.length < 32) throw new Error("Admission signing configuration required");
  return value;
}
export type BaselineCredential = { admissionId: string; epoch: number; purpose: "baseline-only" };
export function issueBaselineCredential(admissionId: string, epoch: number, expiresAt: Date, now=new Date()) {
  const seconds = Math.floor((expiresAt.getTime()-now.getTime())/1000);
  if (!Number.isInteger(epoch) || epoch<1 || seconds<1 || seconds>86400) throw new Error("Invalid credential window");
  return jwt.sign({ admissionId,epoch,purpose:"baseline-only",iat:Math.floor(now.getTime()/1000) },secret(),{
    algorithm:"HS256",issuer:"viettalk-admission",audience:"dart-baseline",expiresIn:seconds });
}
export function verifyBaselineCredential(value: string): BaselineCredential | null {
  try { const p=jwt.verify(value,secret(),{algorithms:["HS256"],issuer:"viettalk-admission",audience:"dart-baseline"}) as jwt.JwtPayload;
    return typeof p.admissionId==="string" && Number.isInteger(p.epoch) && p.purpose==="baseline-only" ? {admissionId:p.admissionId,epoch:p.epoch,purpose:"baseline-only"} : null;
  } catch { return null; }
}
