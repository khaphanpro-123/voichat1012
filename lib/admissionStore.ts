import mongoose from "mongoose";
import { connectResearchDB } from "./researchDb";
const schema=new mongoose.Schema({
  admissionId:{type:String,required:true,unique:true},participantCode:{type:String,required:true,unique:true},
  studyId:{type:String,required:true},ageGroup:{type:String,enum:["g7_9","g11_12","g15_16","g18_19"],required:true},
  evidence:{type:mongoose.Schema.Types.Mixed,required:true},status:{type:String,enum:["invited","claimed","revoked","withdrawn"],required:true},
  invitationDigest:{type:String,select:false},inviteExpiresAt:Date,claimedAt:Date,
  credentialEpoch:{type:Number,required:true},credentialExpiresAt:Date,credentialHours:Number,
  provisionedBy:String,provisionedAt:Date,reviewedAt:Date,baselineCompletedAt:Date,
  useChecks:{type:Number,default:0},revision:{type:Number,required:true},audit:[mongoose.Schema.Types.Mixed],
},{timestamps:true});
schema.index({invitationDigest:1},{unique:true,sparse:true});
const bucketSchema=new mongoose.Schema({key:{type:String,unique:true},attempts:Number,expiresAt:Date});
bucketSchema.index({expiresAt:1},{expireAfterSeconds:0});
function requireAdmissionDatabase(){
  const db=process.env.RESEARCH_MONGO_DB;
  if(!process.env.RESEARCH_MONGO_URI || !db || db.toLowerCase()===(process.env.MONGO_DB??"viettalk").toLowerCase()) throw new Error("Explicit isolated admission database configuration required");
}
export async function admissionModel(){requireAdmissionDatabase();const c=await connectResearchDB();return c.models.Admission??c.model("Admission",schema);}
export async function admissionClaimBucket(){requireAdmissionDatabase();const c=await connectResearchDB();return c.models.AdmissionClaimBucket??c.model("AdmissionClaimBucket",bucketSchema);}
export function publicAdmission(a:any){return{admissionId:a.admissionId,participantCode:a.participantCode,ageGroup:a.ageGroup,status:a.status,
  revision:a.revision,inviteExpiresAt:a.inviteExpiresAt,credentialExpiresAt:a.credentialExpiresAt,baselineCompletedAt:a.baselineCompletedAt,
  evidence:a.evidence,provisionedBy:a.provisionedBy,provisionedAt:a.provisionedAt};}
