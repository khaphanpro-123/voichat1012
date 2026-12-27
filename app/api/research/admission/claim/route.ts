import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { admissionModel, admissionClaimBucket } from "@/lib/admissionStore";
import { invitationDigest, issueBaselineCredential, validateAdmissionEvidence } from "@/lib/admission";
import { assessmentModels } from "@/lib/assessmentStore";
import {validateAssessmentPlan} from "@/lib/assessmentPolicy";
export async function POST(req:NextRequest) {
  if(process.env.DART_RESEARCH_ENABLED!=="true" || process.env.RESEARCH_ADMISSION_ENABLED!=="true")return NextResponse.json({message:"Not found"},{status:404});
  try {
    const b=await req.json();
    if(typeof b.invitation!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(b.invitation)) return NextResponse.json({message:"Invitation unavailable"},{status:403});
    const now=new Date();const Bucket=await admissionClaimBucket();
    const key=createHash("sha256").update(`${req.headers.get("x-real-ip")??"unknown"}|${Math.floor(now.getTime()/600000)}`).digest("hex");
    const limit=await Bucket.findOneAndUpdate({key},{$inc:{attempts:1},$setOnInsert:{expiresAt:new Date(now.getTime()+900000)}},{upsert:true,new:true}).lean() as any;
    if(limit.attempts>8)return NextResponse.json({message:"Try later"},{status:429});
    const Model=await admissionModel();const {Plan}=await assessmentModels();const session=await Model.db.startSession();
    try{return await session.withTransaction(async()=>{
      const a=await Model.findOne({invitationDigest:invitationDigest(b.invitation),status:"invited",inviteExpiresAt:{$gt:now}}).session(session).lean() as any;
      if(!a)return NextResponse.json({message:"Invitation unavailable"},{status:403});
      validateAdmissionEvidence(a.ageGroup,a.evidence,now);
      const plan=await Plan.findOne({participantCode:a.participantCode,ageGroup:a.ageGroup}).session(session).lean() as any;
      if(!plan || new Date(plan.baselineClosesAt)<=now) return NextResponse.json({message:"Approved baseline schedule required"},{status:409});
      validateAssessmentPlan(plan);
      const locked=await Plan.updateOne({_id:plan._id,revision:plan.revision},{$inc:{useChecks:1}},{session});
      if(!locked.matchedCount) return NextResponse.json({message:"Baseline schedule changed"},{status:409});
      const expiresAt=new Date(Math.min(now.getTime()+a.credentialHours*3600000,new Date(plan.baselineClosesAt).getTime()));
      const token=issueBaselineCredential(a.admissionId,a.credentialEpoch,expiresAt,now);
      const used=await Model.updateOne({_id:a._id,status:"invited",credentialEpoch:a.credentialEpoch},{$set:{status:"claimed",claimedAt:now,credentialExpiresAt:expiresAt},$unset:{invitationDigest:1},$inc:{revision:1},$push:{audit:{action:"claimed",at:now}}},{session});
      if(!used.modifiedCount)return NextResponse.json({message:"Invitation unavailable"},{status:409});
      return NextResponse.json({success:true,participantCode:a.participantCode,baselineToken:token,expiresAt,scope:"baseline-only"},{headers:{"Cache-Control":"no-store"}});
    });}finally{await session.endSession();}
  }catch{return NextResponse.json({message:"Invitation unavailable or baseline configuration incomplete"},{status:409});}
}
