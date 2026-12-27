import { NextRequest, NextResponse } from "next/server";
import { assessmentTeacher } from "@/lib/assessmentTeacherAuth";
import { admissionModel, publicAdmission } from "@/lib/admissionStore";
import { newAdmissionInvitation, invitationDigest, validateAdmissionEvidence } from "@/lib/admission";
import { randomBytes } from "crypto";
export async function GET(req: NextRequest) {
  if (!await assessmentTeacher(req)) return NextResponse.json({message:"Forbidden"},{status:403});
  const code=req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({message:"Provide one pseudonymous code"},{status:400});
  const Model=await admissionModel();const a=await Model.findOne({participantCode:code}).lean();
  return NextResponse.json({admission:a?publicAdmission(a):null},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req: NextRequest) {
  const actor=await assessmentTeacher(req);
  if (!actor || req.headers.get("origin")!==req.nextUrl.origin) return NextResponse.json({message:"Forbidden"},{status:403});
  if(process.env.RESEARCH_ADMISSION_ENABLED!=="true") return NextResponse.json({message:"Admission provisioning disabled"},{status:409});
  try {
    const b=await req.json();const Model=await admissionModel();const now=new Date();
    if(b.action==="invite") {
      if(b.confirmExternalRecords!==true) throw new Error("Teacher attestation required");
      validateAdmissionEvidence(b.ageGroup,b.evidence,now);
      const expiry=new Date(b.inviteExpiresAt);
      if(typeof b.inviteExpiresAt!=="string" || !/(Z|[+-]\d\d:\d\d)$/.test(b.inviteExpiresAt) || !Number.isFinite(expiry.getTime()) || expiry<=now || expiry.getTime()-now.getTime()>7*86400000 || !Number.isFinite(b.credentialHours) || b.credentialHours<1 || b.credentialHours>24) throw new Error("Invalid invitation window");
      const invitation=newAdmissionInvitation();
      await Model.create({admissionId:invitation.admissionId,participantCode:invitation.participantCode,studyId:"dart-framework-v1",
        ageGroup:b.ageGroup,evidence:b.evidence,status:"invited",invitationDigest:invitation.invitationDigest,inviteExpiresAt:expiry,
        credentialEpoch:1,credentialHours:b.credentialHours,revision:1,provisionedBy:actor.sub,provisionedAt:now,reviewedAt:now,
        audit:[{action:"invite",actor:actor.sub,at:now,evidence:b.evidence,statement:"external-records-teacher-attested"}]});
      return NextResponse.json({success:true,participantCode:invitation.participantCode,invitation:invitation.invitation,revision:1,inviteExpiresAt:expiry},{headers:{"Cache-Control":"no-store"}});
    }
    if(!["reissue","revoke"].includes(b.action) || !Number.isInteger(b.revision)) throw new Error("Invalid admission action");
    const existing=await Model.findOne({participantCode:b.participantCode}).lean() as any;
    if(!existing || existing.revision!==b.revision) return NextResponse.json({message:"Changed; reload admission"},{status:409});
    if(b.action==="reissue" && (existing.baselineCompletedAt || ["revoked","withdrawn"].includes(existing.status))) throw new Error("Cannot reissue completed/withdrawn admission");
    const invitation=b.action==="reissue"?randomBytes(32).toString("base64url"):null;
    const expires=new Date(b.inviteExpiresAt);
    if(invitation && (typeof b.inviteExpiresAt!=="string" || !/(Z|[+-]\d\d:\d\d)$/.test(b.inviteExpiresAt) || !Number.isFinite(expires.getTime()) || expires<=now || expires.getTime()-now.getTime()>7*86400000)) throw new Error("Invalid reissue window");
    const result=await Model.updateOne({_id:existing._id,revision:b.revision,...(invitation?{baselineCompletedAt:{$exists:false},status:{$in:["invited","claimed"]}}:{})},{$set:{status:invitation?"invited":"revoked",
      ...(invitation?{invitationDigest:invitationDigest(invitation),inviteExpiresAt:expires}:{})},
      $unset:{credentialExpiresAt:1,...(!invitation?{invitationDigest:1}:{})},$inc:{credentialEpoch:1,revision:1},
      $push:{audit:{action:b.action,actor:actor.sub,at:now}}});
    if(!result.modifiedCount) return NextResponse.json({message:"Changed; reload admission"},{status:409});
    return NextResponse.json({success:true,revision:b.revision+1,...(invitation?{invitation}:{})},{headers:{"Cache-Control":"no-store"}});
  } catch {return NextResponse.json({message:"Invalid or unavailable admission; no participant score or CEFR was created"},{status:400});}
}
