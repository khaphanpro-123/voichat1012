import {NextRequest,NextResponse} from "next/server";
import {verifyBaselineCredential} from "@/lib/admission";
import {extractBearerToken} from "@/lib/participantAuth";
import {admissionModel} from "@/lib/admissionStore";
export async function POST(req:NextRequest){
  if(process.env.DART_RESEARCH_ENABLED!=="true")return NextResponse.json({message:"Not found"},{status:404});
  const token=verifyBaselineCredential(extractBearerToken(req.headers.get("authorization"))??"");
  if(!token)return NextResponse.json({message:"Unauthorized"},{status:401});
  const Model=await admissionModel();
  const r=await Model.updateOne({admissionId:token.admissionId,credentialEpoch:token.epoch,status:"claimed"},{$set:{status:"withdrawn"},$unset:{invitationDigest:1,credentialExpiresAt:1},$inc:{credentialEpoch:1,revision:1},$push:{audit:{action:"withdrawn",at:new Date()}}});
  return NextResponse.json({success:!!r.matchedCount});
}
